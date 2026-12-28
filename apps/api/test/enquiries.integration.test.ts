import { randomUUID } from "node:crypto";
import { chmod, mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import type { INestApplication } from "@nestjs/common";
import { afterAll, beforeAll, expect, it } from "vitest";
import {
  BuyerEnquiryListResponse,
  EnquiryResponse,
  FavouriteListResponse,
  SellerEnquiryListResponse,
  SellerListingResponse,
} from "@evone/contracts";
import { createApp, API_PREFIX } from "../src/create-app.js";
import { loadConfig } from "../src/config/env.js";
import {
  seedSessions,
  sessionEnv,
  sessionHeaders,
  sessionIssuer,
} from "./session-fixture.js";
import { db, databaseUrl, run } from "./support.js";

let app: INestApplication, base: string, variantId: string, inbox: string;
const users: Record<string, string> = {};
const actors = [
  ["seller", "USER"],
  ["buyer", "USER"],
  ["flooder", "USER"],
  ["racer", "USER"],
  ["editor", "EDITOR"],
  ["late1", "USER"],
  ["late2", "USER"],
  ["late3", "USER"],
] as const;
const subject = (actor: string) => `enquiry_${run}_${actor}`;
const body = {
  message: "DEMO: is this scooter still available this week?",
  consent: true,
};
const email: Record<string, string> = {};
const send = (actor: string, listingId: string, payload: unknown = body) =>
  fetch(`${base}/listings/${listingId}/enquiries`, {
    method: "POST",
    headers: {
      ...sessionHeaders(subject(actor)),
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });
const mine = (actor: string) =>
  fetch(`${base}/me/enquiries`, { headers: sessionHeaders(subject(actor)) });

type Tx = Parameters<Parameters<typeof db.$transaction>[0]>[0];
const as = <T>(
  actor: string,
  work: (tx: Tx, requestId: string) => Promise<T>,
) =>
  db.$transaction(async (tx) => {
    const requestId = randomUUID();
    await tx.$queryRaw`SELECT set_config('evone.actor_id',${users[actor]!},true),set_config('evone.request_id',${requestId},true)`;
    return work(tx, requestId);
  });

async function listing(publish = true, dealerId: string | null = null) {
  const id = randomUUID();
  const asset = await db.mediaAsset.create({
    data: {
      ownerId: users.seller!,
      contentType: "image/webp",
      sizeBytes: 12,
      status: "READY",
      objectKey: `ready/synthetic-${randomUUID()}.webp`,
      expiresAt: new Date(Date.now() + 300000),
    },
  });
  await as("seller", (tx) =>
    tx.listing.create({
      data: {
        id,
        dealerId,
        sellerUserId: users.seller!,
        slug: `demo-enquiry-${id}`,
      },
    }),
  );
  if (!publish) return id;
  await as("seller", (tx) =>
    tx.listing.update({
      where: { id },
      data: {
        version: 2,
        variantId,
        year: 2024,
        odometerKm: 123,
        city: "DEMO City",
        askingPricePaise: 25000000n,
        ownershipCount: 1,
        conditionNotes: "DEMO synthetic condition.",
      },
    }),
  );
  await as("seller", (tx) =>
    tx.listingMedia.create({
      data: {
        listingId: id,
        mediaAssetId: asset.id,
        position: 0,
        alt: "DEMO synthetic photo",
      },
    }),
  );
  const { version } = await db.listing.findUniqueOrThrow({ where: { id } });
  await as("seller", (tx) =>
    tx.listing.update({
      where: { id },
      data: { status: "PENDING_REVIEW", version: version + 1 },
    }),
  );
  await as("moderator", (tx, requestId) =>
    tx.listingReview.create({
      data: {
        listingId: id,
        listingVersion: version + 1,
        reviewerId: users.moderator!,
        decision: "APPROVE",
        snapshot: {},
        requestId,
      },
    }),
  );
  return id;
}

beforeAll(async () => {
  inbox = await mkdtemp(join(tmpdir(), "evone-enquiry-inbox-"));
  await chmod(inbox, 0o700);
  await seedSessions(db, ...actors.map(([name]) => subject(name)));
  for (const [name] of actors)
    email[name] = (
      await db.authUser.findUniqueOrThrow({
        where: { id: subject(name) },
      })
    ).email;
  app = await createApp({
    db,
    config: loadConfig({
      ...sessionEnv,
      LOCAL_EMAIL_AUTH_INBOX: inbox,
      DATABASE_URL: databaseUrl,
      REDIS_URL: process.env.REDIS_URL ?? "redis://127.0.0.1:6379",
    }),
  });
  await app.listen(0, "127.0.0.1");
  base = `${await app.getUrl()}/${API_PREFIX}`;
  for (const [name, role] of [...actors, ["moderator", "MODERATOR"]] as const) {
    users[name] = (
      await db.user.create({
        data: {
          authIssuer: sessionIssuer,
          authProviderId: subject(name),
          status: "ACTIVE",
          roles: { create: { role, scopeType: "GLOBAL" } },
        },
      })
    ).id;
  }
  const brand = await db.brand.create({
    data: {
      name: "ZZZ DEMO Enquiry Brand",
      slug: `demo-enquiry-${randomUUID()}`,
      isDemo: true,
      status: "PUBLISHED",
    },
  });
  const model = await db.evModel.create({
    data: {
      brandId: brand.id,
      name: "ZZZ DEMO Enquiry Model",
      slug: "demo-model",
      vehicleType: "SCOOTER",
      isDemo: true,
      status: "PUBLISHED",
    },
  });
  variantId = (
    await db.evVariant.create({
      data: {
        modelId: model.id,
        name: "DEMO Enquiry Variant",
        slug: "demo-variant",
        isDemo: true,
        status: "PUBLISHED",
      },
    })
  ).id;
});
afterAll(async () => {
  await app?.close();
  await db.$disconnect();
  if (inbox) await rm(inbox, { recursive: true, force: true });
});

it("stores a consented enquiry and notifies the seller without buyer details", async () => {
  const id = await listing();
  const res = await send("buyer", id);
  expect(res.status).toBe(200);
  const { data } = EnquiryResponse.parse(await res.json());
  expect(data).toMatchObject({ listingId: id, status: "NOTIFIED" });
  expect(
    await db.enquiry.findUniqueOrThrow({ where: { id: data.id } }),
  ).toMatchObject({
    buyerUserId: users.buyer,
    sellerUserId: users.seller,
    contactEmail: email.buyer,
    contactPhone: null,
    consentVersion: "v2",
    status: "NOTIFIED",
  });
  const notice = await readFile(join(inbox, `enquiry-${data.id}.txt`), "utf8");
  expect(notice).toContain(id);
  expect(notice).not.toContain(email.buyer);
  expect(notice).not.toContain(body.message);
});

it.each([
  ["no consent", { ...body, consent: false }],
  ["missing consent", { message: body.message }],
  ["a phone number", { ...body, phone: "9000000000" }],
  ["short message", { ...body, message: "hi" }],
  ["NUL in message", { ...body, message: "DEMO message \u0000 here" }],
  ["client-chosen seller", { ...body, sellerUserId: randomUUID() }],
])("rejects %s and stores nothing", async (_name, payload) => {
  const id = await listing();
  expect((await send("buyer", id, payload)).status).toBe(400);
  expect(await db.enquiry.count({ where: { listingId: id } })).toBe(0);
});

it("requires a session, the right origin and a buyer role", async () => {
  const id = await listing();
  const url = `${base}/listings/${id}/enquiries`;
  const json = { "Content-Type": "application/json" };
  const init = { method: "POST", body: JSON.stringify(body) };
  expect((await fetch(url, { ...init, headers: json })).status).toBe(401);
  expect(
    (
      await fetch(url, {
        ...init,
        headers: {
          ...json,
          ...sessionHeaders(subject("buyer")),
          Origin: "https://evil.example",
        },
      })
    ).status,
  ).toBe(403);
  expect((await send("editor", id)).status).toBe(403);
  expect(await db.enquiry.count({ where: { listingId: id } })).toBe(0);
});

it("hides listings that are not published", async () => {
  expect((await send("buyer", await listing(false))).status).toBe(404);
  expect((await send("buyer", randomUUID())).status).toBe(404);
});

it("refuses an enquiry on your own listing and a repeat on the same listing", async () => {
  const id = await listing();
  expect((await send("seller", id)).status).toBe(409);
  expect((await send("buyer", id)).status).toBe(200);
  expect((await send("buyer", id)).status).toBe(409);
  expect(await db.enquiry.count({ where: { listingId: id } })).toBe(1);
});

it("lets exactly one of many simultaneous duplicates through", async () => {
  const id = await listing();
  const statuses = (
    await Promise.all(Array.from({ length: 8 }, () => send("racer", id)))
  ).map((res) => res.status);
  expect(statuses.filter((status) => status === 200)).toHaveLength(1);
  expect(await db.enquiry.count({ where: { listingId: id } })).toBe(1);
});

it("caps a flood across listings at 10 per day, also under concurrency", async () => {
  const ids = [];
  for (let i = 0; i < 16; i++) ids.push(await listing());
  const statuses = (
    await Promise.all(ids.map((id) => send("flooder", id)))
  ).map((res) => res.status);
  expect(statuses.filter((status) => status === 200)).toHaveLength(10);
  expect(statuses.filter((status) => status === 429)).toHaveLength(6);
  const capped = await send("flooder", await listing());
  expect(capped.status).toBe(429);
  const wait = Number(capped.headers.get("retry-after"));
  expect(wait).toBeGreaterThan(86_000);
  expect(wait).toBeLessThanOrEqual(86_400);
  expect(
    await db.enquiry.count({ where: { buyerUserId: users.flooder } }),
  ).toBe(10);
  expect((await readdir(inbox)).length).toBeGreaterThanOrEqual(10);
}, 60_000);

it("caps what one seller receives at 50 a day, also across buyers at once", async () => {
  const id = await listing();
  const received = () =>
    db.enquiry.count({
      where: {
        sellerUserId: users.seller!,
        createdAt: { gt: new Date(Date.now() - 86_400_000) },
      },
    });
  const seeded = Array.from({ length: 49 - (await received()) }, () => ({
    id: randomUUID(),
    listingId: id,
    buyerUserId: users.editor!,
    sellerUserId: users.seller!,
    status: "CLOSED" as const,
    message: "DEMO earlier synthetic enquiry.",
    contactEmail: "demo@example.test",
    consentVersion: "DEMO",
    consentedAt: new Date(),
  }));
  await db.enquiry.createMany({ data: seeded });
  const responses = await Promise.all(
    ["late1", "late2", "late3"].map((actor) => send(actor, id)),
  );
  expect(responses.map((res) => res.status).sort()).toEqual([200, 429, 429]);
  const capped = responses.find((res) => res.status === 429)!;
  expect(Number(capped.headers.get("retry-after"))).toBeGreaterThan(80_000);
  expect(await received()).toBe(50);
  await db.enquiry.deleteMany({
    where: { id: { in: seeded.map((r) => r.id) } },
  });
});

it("retries a failed seller notice when the buyer tries again", async () => {
  const id = await listing();
  await chmod(inbox, 0o755);
  const first = await send("racer", id);
  expect(first.status).toBe(200);
  const { data } = EnquiryResponse.parse(await first.json());
  expect(data.status).toBe("NEW");
  await chmod(inbox, 0o700);
  expect((await send("racer", id)).status).toBe(409);
  expect(
    await db.enquiry.findUniqueOrThrow({ where: { id: data.id } }),
  ).toMatchObject({ status: "NOTIFIED" });
  expect(await readdir(inbox)).toContain(`enquiry-${data.id}.txt`);
});

it.each(["SPAM", "BLOCKED"] as const)(
  "refuses a new enquiry after one was marked %s",
  async (status) => {
    const id = await listing();
    await db.enquiry.create({
      data: {
        listingId: id,
        buyerUserId: users.racer!,
        sellerUserId: users.seller!,
        message: body.message,
        contactEmail: email.racer,
        consentVersion: "v2",
        consentedAt: new Date(),
        status,
      },
    });
    expect((await send("racer", id)).status).toBe(409);
    expect(await db.enquiry.count({ where: { listingId: id } })).toBe(1);
    // BLOCKED is per seller: clear it so later tests can use this pair.
    await db.enquiry.deleteMany({ where: { listingId: id } });
  },
);

it("shows a buyer only their own enquiries and statuses, without contact details", async () => {
  const res = await mine("buyer");
  expect(res.status).toBe(200);
  const text = await res.text();
  const { data } = BuyerEnquiryListResponse.parse(JSON.parse(text));
  expect(data).toHaveLength(2);
  expect(text).not.toContain(email.buyer);
  const rows = await db.enquiry.findMany({
    where: { id: { in: data.map(({ id }) => id) } },
  });
  expect(rows.every(({ buyerUserId }) => buyerUserId === users.buyer)).toBe(
    true,
  );
  expect((await mine("editor")).status).toBe(403);
});

const call = (actor: string, method: string, path: string, payload?: unknown) =>
  fetch(base + path, {
    method,
    headers: {
      ...sessionHeaders(subject(actor)),
      "Content-Type": "application/json",
    },
    ...(payload === undefined ? {} : { body: JSON.stringify(payload) }),
  });
const inboxOf = async (actor: string) => {
  const res = await call(actor, "GET", "/seller/enquiries");
  expect(res.status).toBe(200);
  return SellerEnquiryListResponse.parse(await res.json()).data;
};
const act = (actor: string, id: string, action: string) =>
  call(actor, "POST", `/seller/enquiries/${id}/status`, { action });
async function lead() {
  await db.enquiry.deleteMany();
  const id = await listing();
  const res = await send("buyer", id);
  expect(res.status).toBe(200);
  return EnquiryResponse.parse(await res.json()).data;
}

it("shows a lead, with the consented email, only to the listing's owner", async () => {
  const { id } = await lead();
  expect(await inboxOf("seller")).toEqual([
    expect.objectContaining({
      id,
      message: body.message,
      email: email.buyer,
      phone: null,
      status: "NOTIFIED",
    }),
  ]);
  for (const actor of ["buyer", "flooder", "racer"])
    expect(await inboxOf(actor)).toEqual([]);
  expect((await call("editor", "GET", "/seller/enquiries")).status).toBe(403);
  expect((await fetch(`${base}/seller/enquiries`)).status).toBe(401);
});

it("does not let anyone but the owner act on a lead", async () => {
  const { id } = await lead();
  for (const actor of ["buyer", "racer"])
    expect((await act(actor, id, "BLOCK")).status).toBe(404);
  expect((await act("seller", randomUUID(), "CLOSE")).status).toBe(404);
  expect((await act("seller", id, "DELETE")).status).toBe(400);
  expect(await db.enquiry.findUniqueOrThrow({ where: { id } })).toMatchObject({
    status: "NOTIFIED",
  });
});

it("moves a lead through acknowledge and close, and stops showing the email", async () => {
  const { id } = await lead();
  expect((await act("seller", id, "ACKNOWLEDGE")).status).toBe(200);
  expect((await act("seller", id, "ACKNOWLEDGE")).status).toBe(409);
  expect((await act("seller", id, "CLOSE")).status).toBe(200);
  expect(await inboxOf("seller")).toEqual([
    expect.objectContaining({
      id,
      status: "CLOSED",
      email: null,
      phone: null,
    }),
  ]);
  expect((await act("seller", id, "ACKNOWLEDGE")).status).toBe(409);
});

it("hides spam from the inbox", async () => {
  const { id } = await lead();
  expect((await act("seller", id, "SPAM")).status).toBe(200);
  expect(await inboxOf("seller")).toEqual([]);
});

it("blocking a buyer hides all their leads to this seller and stops new ones", async () => {
  const { id } = await lead();
  expect((await send("buyer", await listing())).status).toBe(200);
  expect(await inboxOf("seller")).toHaveLength(2);
  expect((await act("seller", id, "BLOCK")).status).toBe(200);
  expect(await inboxOf("seller")).toEqual([]);
  expect((await send("buyer", await listing())).status).toBe(409);
  await db.enquiry.deleteMany();
});

it("saves, lists and removes a listing for the signed-in user only", async () => {
  const id = await listing();
  const saved = async (actor: string) => {
    const res = await call(actor, "GET", "/me/favourites");
    expect(res.status).toBe(200);
    return FavouriteListResponse.parse(await res.json()).data;
  };
  for (let i = 0; i < 2; i++)
    expect(
      (await call("buyer", "POST", "/me/favourites", { listingId: id })).status,
    ).toBe(200);
  expect(await saved("buyer")).toEqual([
    expect.objectContaining({ listingId: id, city: "DEMO City", year: 2024 }),
  ]);
  expect(await saved("racer")).toEqual([]);
  expect(
    (await call("racer", "DELETE", `/me/favourites/${id}`, {})).status,
  ).toBe(200);
  expect(await saved("buyer")).toHaveLength(1);
  expect(
    (await call("buyer", "DELETE", `/me/favourites/${id}`, {})).status,
  ).toBe(200);
  expect(await saved("buyer")).toEqual([]);
});

it("cannot save a hidden listing, and hides a saved one once it is unpublished", async () => {
  expect(
    (
      await call("buyer", "POST", "/me/favourites", {
        listingId: await listing(false),
      })
    ).status,
  ).toBe(404);
  const id = await listing();
  expect(
    (await call("buyer", "POST", "/me/favourites", { listingId: id })).status,
  ).toBe(200);
  const { version } = await db.listing.findUniqueOrThrow({ where: { id } });
  await as("seller", (tx) =>
    tx.listing.update({
      where: { id },
      data: { status: "ARCHIVED", version: version + 1 },
    }),
  );
  const res = await call("buyer", "GET", "/me/favourites");
  expect(FavouriteListResponse.parse(await res.json()).data).toEqual([]);
});

it.each(["SPAM", "BLOCK"])(
  "does not tell the buyer that the seller chose %s",
  async (action) => {
    const { id } = await lead();
    expect((await act("seller", id, action)).status).toBe(200);
    const res = await call("buyer", "GET", "/me/enquiries");
    expect(BuyerEnquiryListResponse.parse(await res.json()).data).toEqual([
      expect.objectContaining({ id, status: "CLOSED", message: body.message }),
    ]);
  },
);

it("returns the buyer's own message, with a link only while the listing is public", async () => {
  await db.enquiry.deleteMany();
  const live = await listing();
  const archived = await listing();
  const question = "DEMO: does this one come with a charger?";
  const other = "DEMO: a different buyer's private question.";
  const created = await send("buyer", archived);
  expect(created.status).toBe(200);
  // Only the buyer's own list carries the two extra fields.
  const { data: enquiry } = EnquiryResponse.parse(await created.json());
  expect(enquiry).not.toHaveProperty("message");
  expect(enquiry).not.toHaveProperty("listingSlug");
  expect(
    (await send("buyer", live, { ...body, message: question })).status,
  ).toBe(200);
  expect((await send("racer", live, { ...body, message: other })).status).toBe(
    200,
  );
  const sent = async () => {
    const res = await mine("buyer");
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(text).not.toContain(other);
    expect(text).not.toContain(email.seller);
    return BuyerEnquiryListResponse.parse(JSON.parse(text)).data.map(
      ({ listingId, message, listingSlug }) => ({
        listingId,
        message,
        listingSlug,
      }),
    );
  };
  const row = (id: string, message: string, open = true) => ({
    listingId: id,
    message,
    listingSlug: open ? `demo-enquiry-${id}` : null,
  });
  expect(await sent()).toEqual([
    row(live, question),
    row(archived, body.message),
  ]);

  const { version } = await db.listing.findUniqueOrThrow({
    where: { id: archived },
  });
  await as("seller", (tx) =>
    tx.listing.update({
      where: { id: archived },
      data: { status: "ARCHIVED", version: version + 1 },
    }),
  );
  expect(await sent()).toEqual([
    row(live, question),
    row(archived, body.message, false),
  ]);

  // Still PUBLISHED, but hidden from the public: the whole rule applies.
  const status = (value: "ACTIVE" | "SUSPENDED") =>
    db.user.update({ where: { id: users.seller! }, data: { status: value } });
  await status("SUSPENDED");
  try {
    expect(await sent()).toEqual([
      row(live, question, false),
      row(archived, body.message, false),
    ]);
  } finally {
    await status("ACTIVE");
  }
});

it("reporting spam stops the buyer contacting this seller on other listings", async () => {
  const { id } = await lead();
  expect((await act("seller", id, "SPAM")).status).toBe(200);
  expect((await send("buyer", await listing())).status).toBe(409);
});

it("keeps an open lead visible behind 50 newer closed ones", async () => {
  const { id } = await lead();
  const row = await db.enquiry.findUniqueOrThrow({ where: { id } });
  await db.enquiry.createMany({
    data: Array.from({ length: 50 }, (_, i) => ({
      listingId: row.listingId,
      buyerUserId: row.buyerUserId,
      sellerUserId: row.sellerUserId,
      message: "DEMO closed enquiry",
      contactPhone: "9000000000",
      consentVersion: "v1",
      consentedAt: new Date(),
      status: "CLOSED" as const,
      createdAt: new Date(Date.now() + (i + 1) * 1000),
    })),
  });
  expect((await inboxOf("seller")).map((item) => item.id)).toContain(id);
  await db.enquiry.deleteMany();
});

it.each(["dealer suspended", "member removed"])(
  "takes the buyer's lead out of the seller's inbox once the %s",
  async (event) => {
    await db.enquiry.deleteMany();
    const { id: dealerId } = await db.dealerOrg.create({
      data: {
        displayName: "DEMO Enquiry Motors",
        city: "DEMO City",
        status: "APPROVED",
        verifiedScope: "DEMO trading name",
        verifiedAt: new Date("2026-01-10"),
        verifiedUntil: new Date(Date.now() + 86_400_000),
        members: { create: { userId: users.seller! } },
      },
    });
    expect((await send("buyer", await listing(true, dealerId))).status).toBe(
      200,
    );
    expect((await inboxOf("seller"))[0]?.email).toBe(email.buyer);
    if (event === "member removed")
      await db.dealerMember.updateMany({
        where: { dealerId },
        data: { active: false },
      });
    else
      await db.dealerOrg.update({
        where: { id: dealerId },
        data: { status: "SUSPENDED" },
      });
    expect(await inboxOf("seller")).toEqual([]);
  },
);

const versionOf = async (id: string) =>
  (await db.listing.findUniqueOrThrow({ where: { id } })).version;
const change = async (
  id: string,
  action: string,
  actor = "seller",
  version?: number,
) =>
  call(actor, "POST", `/listings/${id}/status`, {
    action,
    version: version ?? (await versionOf(id)),
  });

it.each([
  ["ARCHIVE", "ARCHIVED"],
  ["MARK_SOLD", "SOLD"],
  ["EDIT", "DRAFT"],
])(
  "owner %s takes a published listing to %s and off the site",
  async (action, status) => {
    const id = await listing();
    const res = await change(id, action);
    expect(res.status).toBe(200);
    expect(SellerListingResponse.parse(await res.json()).data.status).toBe(
      status,
    );
    expect((await fetch(`${base}/used-evs/demo-enquiry-${id}`)).status).toBe(
      404,
    );
    expect(
      await db.listingHistory.count({
        where: {
          listingId: id,
          actorUserId: users.seller,
          toStatus: status as "DRAFT",
        },
      }),
    ).toBeGreaterThan(0);
  },
);

it("an archived listing can be reopened as a draft, and a sold one cannot", async () => {
  const archived = await listing();
  expect((await change(archived, "ARCHIVE")).status).toBe(200);
  expect((await change(archived, "EDIT")).status).toBe(200);
  const sold = await listing();
  expect((await change(sold, "MARK_SOLD")).status).toBe(200);
  for (const action of ["EDIT", "ARCHIVE", "MARK_SOLD"])
    expect((await change(sold, action)).status).toBe(409);
});

it("refuses a status change on a draft, with a stale version, or with a made-up action", async () => {
  expect((await change(await listing(false), "MARK_SOLD")).status).toBe(409);
  const id = await listing();
  expect((await change(id, "ARCHIVE", "seller", 1)).status).toBe(409);
  expect((await change(id, "PUBLISH")).status).toBe(400);
  expect((await db.listing.findUniqueOrThrow({ where: { id } })).status).toBe(
    "PUBLISHED",
  );
});

it("only the owner can change a listing's status", async () => {
  const id = await listing();
  for (const actor of ["buyer", "racer"])
    expect((await change(id, "ARCHIVE", actor)).status).toBe(404);
  expect((await change(id, "ARCHIVE", "editor")).status).toBe(403);
  expect((await db.listing.findUniqueOrThrow({ where: { id } })).status).toBe(
    "PUBLISHED",
  );
});

it.each(["EDIT", "MARK_SOLD"])(
  "%s closes open enquiries, so buyers' numbers do not carry over",
  async (action) => {
    await db.enquiry.deleteMany();
    const id = await listing();
    expect((await send("buyer", id)).status).toBe(200);
    expect((await change(id, action)).status).toBe(200);
    expect(await inboxOf("seller")).toEqual([
      expect.objectContaining({ listingId: id, status: "CLOSED", phone: null }),
    ]);
  },
);

it("a removed dealer member cannot change the dealer's listing", async () => {
  const { id: dealerId } = await db.dealerOrg.create({
    data: {
      displayName: "DEMO Status Motors",
      city: "DEMO City",
      status: "APPROVED",
      verifiedScope: "DEMO trading name",
      verifiedAt: new Date("2026-01-10"),
      verifiedUntil: new Date(Date.now() + 86_400_000),
      members: { create: { userId: users.seller! } },
    },
  });
  const id = await listing(true, dealerId);
  await db.dealerMember.updateMany({
    where: { dealerId },
    data: { active: false },
  });
  for (const action of ["MARK_SOLD", "ARCHIVE", "EDIT"])
    expect((await change(id, action)).status).toBe(403);
  expect((await db.listing.findUniqueOrThrow({ where: { id } })).status).toBe(
    "PUBLISHED",
  );
});

it("keeps showing the phone on an older consent v1 enquiry", async () => {
  await db.enquiry.deleteMany();
  await db.enquiry.create({
    data: {
      listingId: await listing(),
      buyerUserId: users.buyer!,
      sellerUserId: users.seller!,
      message: body.message,
      contactPhone: "9000000000",
      consentVersion: "v1",
      consentedAt: new Date(),
    },
  });
  const res = await fetch(`${base}/seller/enquiries`, {
    headers: sessionHeaders(subject("seller")),
  });
  expect(SellerEnquiryListResponse.parse(await res.json()).data).toEqual([
    expect.objectContaining({ phone: "9000000000", email: null }),
  ]);
  await db.enquiry.deleteMany();
});
