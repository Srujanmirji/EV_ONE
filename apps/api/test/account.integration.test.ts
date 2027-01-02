import { randomUUID } from "node:crypto";
import type { INestApplication } from "@nestjs/common";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  AccountExportResponse,
  AdminDeletionListResponse,
  AdminDeletionResponse,
  ConsentListResponse,
  MyProfileResponse,
  ConsentResponse,
  DeletionRequestResponse,
  SellerEnquiryListResponse,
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

type Tx = Parameters<Parameters<typeof db.$transaction>[0]>[0];
let app: INestApplication, base: string;
const users: Record<string, string> = {};
const enquiries: Record<string, string> = {};
let listingId: string;
const subject = (actor: string) => `account_${run}_${actor}`;
const call = (method: string, path: string, actor = "alice") =>
  fetch(`${base}${path}`, { method, headers: sessionHeaders(subject(actor)) });
const consents = async (actor: string) =>
  ConsentListResponse.parse(
    await (await call("GET", "/me/consents", actor)).json(),
  ).data;
const exported = async (actor: string) => {
  const res = await call("GET", "/me/export", actor);
  expect(res.status).toBe(200);
  expect(res.headers.get("cache-control")).toBe("no-store");
  return AccountExportResponse.parse(await res.json()).data;
};
const deletion = async (method: string, actor: string) =>
  DeletionRequestResponse.parse(
    await (await call(method, "/me/delete-request", actor)).json(),
  ).data;

async function enquiry(buyer: string, phone: string, status = "NEW" as const) {
  return (
    await db.enquiry.create({
      data: {
        listingId,
        buyerUserId: users[buyer]!,
        sellerUserId: users.seller!,
        message: `DEMO message from ${buyer}`,
        contactPhone: phone,
        consentVersion: "v1",
        consentedAt: new Date(),
        status,
      },
    })
  ).id;
}

beforeAll(async () => {
  const actors = ["alice", "bob", "seller", "suspended", "nobody"];
  await seedSessions(db, ...actors.map(subject));
  app = await createApp({
    db,
    config: loadConfig({
      ...sessionEnv,
      DATABASE_URL: databaseUrl,
      REDIS_URL: process.env.REDIS_URL ?? "redis://127.0.0.1:6379",
    }),
  });
  await app.listen(0, "127.0.0.1");
  base = `${await app.getUrl()}/${API_PREFIX}`;
  for (const name of actors.filter((actor) => actor !== "nobody"))
    users[name] = (
      await db.user.create({
        data: {
          authIssuer: sessionIssuer,
          authProviderId: subject(name),
          status: name === "suspended" ? "SUSPENDED" : "ACTIVE",
          roles: { create: { role: "USER", scopeType: "GLOBAL" } },
        },
      })
    ).id;
  listingId = randomUUID();
  const asSeller = (work: (tx: Tx) => Promise<unknown>) =>
    db.$transaction(async (tx) => {
      // The listing triggers require to know who is writing.
      await tx.$queryRaw`SELECT set_config('evone.actor_id',${users.seller!},true),set_config('evone.request_id',${randomUUID()},true)`;
      await work(tx);
    });
  await asSeller((tx) =>
    tx.listing.create({
      data: {
        id: listingId,
        sellerUserId: users.seller!,
        slug: `demo-account-${listingId}`,
      },
    }),
  );
  await asSeller((tx) =>
    tx.listing.update({
      where: { id: listingId },
      data: { version: 2, city: "DEMO City", askingPricePaise: 8_500_000n },
    }),
  );
  enquiries.alice = await enquiry("alice", "9000000001");
  enquiries.bob = await enquiry("bob", "9000000002");
  await db.favourite.create({ data: { userId: users.alice!, listingId } });
});
afterAll(async () => {
  await app?.close();
  await db.$disconnect();
});

describe("access", () => {
  it.each([
    ["GET", "/me/consents"],
    ["GET", "/me/export"],
    ["GET", "/me/delete-request"],
    ["POST", "/me/delete-request"],
    ["DELETE", "/me/delete-request"],
  ])("%s %s needs a session and an account", async (method, path) => {
    expect((await fetch(`${base}${path}`, { method })).status).toBe(401);
    expect((await call(method, path, "nobody")).status).toBe(403);
  });

  it("keeps data rights for a suspended account", async () => {
    expect((await call("GET", "/me/export", "suspended")).status).toBe(200);
  });
});

describe("only your own data", () => {
  it("lists only your own consents", async () => {
    expect((await consents("alice")).map((row) => row.id)).toEqual([
      enquiries.alice,
    ]);
    expect((await consents("bob")).map((row) => row.id)).toEqual([
      enquiries.bob,
    ]);
    expect(await consents("seller")).toEqual([]);
  });

  it("exports nothing of another person", async () => {
    const alice = JSON.stringify(await exported("alice"));
    expect(alice).toContain("9000000001");
    for (const other of ["9000000002", "from bob", enquiries.bob!, users.bob!])
      expect(alice).not.toContain(other);
    // Not even the id of the seller she contacted.
    expect(alice).not.toContain(users.seller!);
  });

  it("does not put buyers' messages or numbers in the seller's file", async () => {
    const seller = await exported("seller");
    expect(seller.listings).toEqual([
      expect.objectContaining({ id: listingId, askingPricePaise: "8500000" }),
    ]);
    const text = JSON.stringify(seller);
    for (const theirs of ["9000000001", "9000000002", "from alice"])
      expect(text).not.toContain(theirs);
  });

  it("says that the activity list carries ids from moderation work", async () => {
    const listing = randomUUID();
    await db.auditEvent.create({
      data: {
        actorUserId: users.bob!,
        scope: "ACCOUNT",
        scopeId: users.bob!,
        resourceId: listing,
        action: "LISTING_ACCESS",
        outcome: "ALLOWED",
        requestId: randomUUID(),
      },
    });
    const res = await call("GET", "/me/export", "bob");
    const file = (await res.json()) as {
      data: { activity: unknown[]; notIncluded: string[] };
    };
    expect(JSON.stringify(file.data.activity)).toContain(listing);
    const note = file.data.notIncluded.join(" ");
    expect(note).toMatch(/activity .*ids/i);
    expect(note).not.toContain("Records of moderation");
  });

  it("never exports a session token", async () => {
    const data = await exported("alice");
    expect(data.sessions).toHaveLength(1);
    expect(data.account.email).toMatch(/@example\.test$/);
    const { token } = await db.authSession.findFirstOrThrow({
      where: { userId: subject("alice") },
    });
    expect(JSON.stringify(data)).not.toContain(token);
  });

  it("ignores a user id slipped into the request", async () => {
    const res = await call("GET", `/me/export?userId=${users.bob}`, "alice");
    expect(await res.text()).not.toContain("9000000002");
  });

  it("cannot withdraw someone else's consent", async () => {
    const res = await call(
      "POST",
      `/me/consents/${enquiries.alice}/withdraw`,
      "bob",
    );
    expect(res.status).toBe(404);
    expect((await consents("alice"))[0]!.withdrawnAt).toBeNull();
  });
});

describe("what the export holds", () => {
  const phone = "9000000009";
  const membership = async (actor: string) =>
    (await exported(actor)).dealerMemberships[0]!.dealer;

  beforeAll(async () => {
    const actors = ["founder", "partner", "staff"];
    await seedSessions(db, ...actors.map(subject));
    for (const name of actors)
      users[name] = (
        await db.user.create({
          data: {
            authIssuer: sessionIssuer,
            authProviderId: subject(name),
            status: "ACTIVE",
            roles: { create: { role: "USER", scopeType: "GLOBAL" } },
          },
        })
      ).id;
    // As in an application: the dealer and its first owner are made together.
    const { id: dealerId } = await db.dealerOrg.create({
      data: {
        displayName: "DEMO Motors",
        city: "DEMO City",
        contactPhone: phone,
        members: { create: { userId: users.founder!, role: "OWNER" } },
      },
    });
    await db.dealerMember.create({
      data: { dealerId, userId: users.partner!, role: "OWNER" },
    });
    await db.dealerMember.create({
      data: { dealerId, userId: users.staff!, role: "STAFF" },
    });
  });

  it("gives the dealer phone only to the owner who supplied it", async () => {
    expect(await membership("founder")).toMatchObject({ contactPhone: phone });
    for (const other of ["staff", "partner"]) {
      const file = await exported(other);
      expect(JSON.stringify(file)).not.toContain(phone);
      expect(file.notIncluded.join(" ")).toMatch(/dealer.*phone/i);
    }
  });

  it("lists your own reports, and names the ones about your listings as left out", async () => {
    await db.listingReport.create({
      data: {
        listingId,
        reporterId: users.staff!,
        category: "OTHER",
        note: "DEMO report note",
      },
    });
    const mine = await exported("staff");
    expect(mine.listingReports).toEqual([
      expect.objectContaining({
        listingId,
        category: "OTHER",
        note: "DEMO report note",
        status: "OPEN",
      }),
    ]);
    const theirs = await exported("seller");
    expect(theirs.listingReports).toEqual([]);
    expect(JSON.stringify(theirs)).not.toContain("DEMO report note");
    expect(theirs.notIncluded.join(" ")).toMatch(
      /reports other people made about your listings/i,
    );
  });

  it("lists every payment taken from you and the wording you agreed to", async () => {
    const partner = await db.financePartner.create({
      data: {
        name: "DEMO Partner A",
        adapter: "fake",
        purposes: ["LOAN"],
        status: "APPROVED",
      },
    });
    await db.financeLead.create({
      data: {
        userId: users.staff!,
        purpose: "LOAN",
        contactName: "DEMO Person",
        contactPhone: phone,
        city: "DEMO City",
        consents: {
          create: {
            partnerId: partner.id,
            consentVersion: "demo-v1",
            consentText: "DEMO: share my request with DEMO Partner A.",
            consentedAt: new Date(),
          },
        },
      },
    });
    await db.financePartner.update({
      where: { id: partner.id },
      data: { name: "DEMO Partner B" },
    });
    await db.order.create({
      data: {
        userId: users.staff!,
        address: {},
        subtotalPaise: 100n,
        shippingPaise: 0n,
        taxIncludedPaise: 0n,
        totalPaise: 100n,
        rulesVersion: "draft-demo",
        expiresAt: new Date(),
        payments: {
          create: {
            providerPaymentId: `pay_demo_${run}`,
            amountPaise: 100n,
            currency: "INR",
            kind: "EXTRA",
          },
        },
      },
    });
    const mine = await exported("staff");
    expect(mine.financeLeads).toMatchObject([
      {
        consents: [
          { consentText: "DEMO: share my request with DEMO Partner A." },
        ],
      },
    ]);
    expect(mine.orders).toMatchObject([
      {
        payments: [
          {
            providerPaymentId: `pay_demo_${run}`,
            amountPaise: "100",
            currency: "INR",
            kind: "EXTRA",
          },
        ],
      },
    ]);
  });

  it("puts your declarations inside each listing", async () => {
    await db.listingDeclaration.create({
      data: {
        listingId,
        listingVersion: 2,
        declarationVersion: "demo-v1",
        declaredById: users.seller!,
      },
    });
    expect((await exported("seller")).listings[0]!.declarations).toEqual([
      expect.objectContaining({
        listingVersion: 2,
        declarationVersion: "demo-v1",
        declaredAt: expect.any(String) as string,
      }),
    ]);
  });
});

describe("withdrawing consent", () => {
  it("closes the enquiry and takes the number from the seller's inbox", async () => {
    const path = `/me/consents/${enquiries.alice}/withdraw`;
    const first = ConsentResponse.parse(
      await (await call("POST", path)).json(),
    ).data;
    expect(first).toMatchObject({ status: "CLOSED" });
    expect(first.withdrawnAt).not.toBeNull();
    // A repeat keeps the first time.
    const again = ConsentResponse.parse(
      await (await call("POST", path)).json(),
    ).data;
    expect(again.withdrawnAt).toBe(first.withdrawnAt);

    const inbox = SellerEnquiryListResponse.parse(
      await (await call("GET", "/seller/enquiries", "seller")).json(),
    ).data;
    expect(inbox.find((row) => row.id === enquiries.alice)!.phone).toBeNull();
    expect(inbox.find((row) => row.id === enquiries.bob)!.phone).toBe(
      "9000000002",
    );
    // The database refuses to reopen it.
    await expect(
      db.enquiry.update({
        where: { id: enquiries.alice },
        data: { status: "NEW" },
      }),
    ).rejects.toThrow();
  });

  it("takes the shared email from the seller too, and exports it to the buyer", async () => {
    const email = "buyer@example.test";
    const { id } = await db.enquiry.create({
      data: {
        listingId,
        buyerUserId: users.suspended!,
        sellerUserId: users.seller!,
        message: "DEMO message with an email",
        contactEmail: email,
        consentVersion: "v2",
        consentedAt: new Date(),
      },
    });
    const sellerRow = async () =>
      SellerEnquiryListResponse.parse(
        await (await call("GET", "/seller/enquiries", "seller")).json(),
      ).data.find((row) => row.id === id)!;
    expect((await sellerRow()).email).toBe(email);
    expect((await exported("suspended")).enquiriesSent).toEqual([
      expect.objectContaining({ contactEmail: email }),
    ]);
    await call("POST", `/me/consents/${id}/withdraw`, "suspended");
    expect((await sellerRow()).email).toBeNull();
    expect(JSON.stringify(await exported("seller"))).not.toContain(email);
  });

  it("does not tell the buyer they were reported", async () => {
    await db.enquiry.update({
      where: { id: enquiries.bob },
      data: { status: "SPAM" },
    });
    expect((await consents("bob"))[0]!.status).toBe("CLOSED");
    expect((await exported("bob")).enquiriesSent[0]!.status).toBe("CLOSED");
    await call("POST", `/me/consents/${enquiries.bob}/withdraw`, "bob");
    // The seller's report still stands.
    const row = await db.enquiry.findUniqueOrThrow({
      where: { id: enquiries.bob },
    });
    expect(row.status).toBe("SPAM");
    expect(row.consentRevokedAt).not.toBeNull();
  });
});

describe("display name", () => {
  const save = (displayName: unknown, actor = "alice") =>
    fetch(`${base}/me/profile`, {
      method: "PATCH",
      headers: {
        ...sessionHeaders(subject(actor)),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ displayName }),
    });
  const read = async (actor = "alice") =>
    MyProfileResponse.parse(
      await (await call("GET", "/me/profile", actor)).json(),
    ).data;

  it("is the person's own, is exported, and an empty name removes it", async () => {
    expect(await read()).toEqual({ displayName: null });
    expect((await save("  DEMO Asha  ")).status).toBe(200);
    expect(await read()).toEqual({ displayName: "DEMO Asha" });
    expect(await read("bob")).toEqual({ displayName: null });
    expect((await exported("alice")).account.displayName).toBe("DEMO Asha");

    for (const bad of ["x".repeat(81), "a\u0000b", "a\u202eb", "a\nb", 5])
      expect((await save(bad)).status).toBe(400);
    expect(await read()).toEqual({ displayName: "DEMO Asha" });

    expect((await save("")).status).toBe(200);
    expect(await read()).toEqual({ displayName: null });
    expect(await db.profile.count({ where: { userId: users.alice } })).toBe(0);
  });
});

describe("deletion request", () => {
  it("records one request, lets its owner cancel it, and deletes nothing", async () => {
    expect(await deletion("GET", "alice")).toBeNull();
    const [first, second] = await Promise.all([
      deletion("POST", "alice"),
      deletion("POST", "alice"),
    ]);
    expect(first!.status).toBe("PENDING");
    expect(second!.id).toBe(first!.id);

    expect(await deletion("GET", "bob")).toBeNull();
    expect(await deletion("DELETE", "bob")).toBeNull();
    expect((await deletion("GET", "alice"))!.status).toBe("PENDING");

    expect((await deletion("DELETE", "alice"))!.status).toBe("CANCELLED");
    expect(
      await db.accountDeletionRequest.count({
        where: { userId: users.alice },
      }),
    ).toBe(1);
    expect(
      await db.enquiry.count({ where: { buyerUserId: users.alice } }),
    ).toBe(1);
    expect(
      await db.user.findUniqueOrThrow({ where: { id: users.alice } }),
    ).toMatchObject({ status: "ACTIVE" });
  });
});

describe("admin deletion requests", () => {
  const post = (id: string, body: unknown, actor = "admin") =>
    fetch(`${base}/admin/deletion-requests/${id}/status`, {
      method: "POST",
      headers: {
        ...sessionHeaders(subject(actor)),
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });
  const queue = async (view: string) =>
    AdminDeletionListResponse.parse(
      await (
        await call("GET", `/admin/deletion-requests?view=${view}`, "admin")
      ).json(),
    ).data.items;

  beforeAll(async () => {
    await seedSessions(db, subject("admin"));
    users.admin = (
      await db.user.create({
        data: {
          authIssuer: sessionIssuer,
          authProviderId: subject("admin"),
          status: "ACTIVE",
          roles: { create: { role: "ADMIN", scopeType: "GLOBAL" } },
        },
      })
    ).id;
  });

  it("is admin only", async () => {
    expect((await call("GET", "/admin/deletion-requests")).status).toBe(403);
    expect((await fetch(`${base}/admin/deletion-requests`)).status).toBe(401);
    expect(
      (await post(randomUUID(), { status: "IN_PROGRESS" }, "bob")).status,
    ).toBe(403);
  });

  it("records each step with an audit row and erases nothing", async () => {
    const mine = await deletion("POST", "bob");
    const id = mine!.id;
    expect((await queue("open")).map((row) => row.id)).toContain(id);
    expect((await post(id, { status: "REJECTED" })).status).toBe(400);
    expect((await post(id, { status: "IN_PROGRESS" })).status).toBe(200);
    expect((await post(id, { status: "IN_PROGRESS" })).status).toBe(409);
    // Still one open request per person, and they see where it stands.
    expect(await deletion("POST", "bob")).toMatchObject({
      id,
      status: "IN_PROGRESS",
    });

    const reason = "DEMO waiting for legal retention rules.";
    const rejected = AdminDeletionResponse.parse(
      await (await post(id, { status: "REJECTED", reason })).json(),
    ).data;
    expect(rejected.resolutionNote).toBe(reason);
    expect(rejected.resolvedAt).not.toBeNull();
    expect((await post(id, { status: "COMPLETED" })).status).toBe(409);
    expect((await queue("closed")).map((row) => row.id)).toContain(id);
    expect((await queue("open")).map((row) => row.id)).not.toContain(id);
    expect(await db.user.count({ where: { id: users.bob! } })).toBe(1);

    const events = await db.auditEvent.findMany({
      where: { resourceId: id, actorUserId: users.admin! },
      select: { action: true, outcome: true },
    });
    expect(events).toEqual(
      expect.arrayContaining([
        { action: "DELETION_START", outcome: "ALLOWED" },
        { action: "DELETION_START", outcome: "DENIED" },
        { action: "DELETION_REJECT", outcome: "ALLOWED" },
        { action: "DELETION_COMPLETE", outcome: "DENIED" },
      ]),
    );
    // The person's own view never carries the admin note.
    expect(await deletion("GET", "bob")).not.toHaveProperty("resolutionNote");
  });

  it("skips nothing when the cursor request leaves the queue", async () => {
    const people: string[] = [];
    const ids: string[] = [];
    try {
      // Older than any other request, so these lead the open queue.
      for (let n = 0; n < 22; n++) {
        const row = await db.accountDeletionRequest.create({
          data: {
            requestedAt: new Date(Date.UTC(1990, 0, 1, 0, n)),
            user: {
              create: {
                authIssuer: sessionIssuer,
                authProviderId: subject(`paged${n}`),
                status: "ACTIVE",
              },
            },
          },
        });
        ids.push(row.id);
        people.push(row.userId);
      }
      const page = async (cursor = "") =>
        AdminDeletionListResponse.parse(
          await (
            await call(
              "GET",
              `/admin/deletion-requests?view=open${cursor}`,
              "admin",
            )
          ).json(),
        ).data;
      const first = await page();
      expect(first.items.map((row) => row.id)).toEqual(ids.slice(0, 20));
      const reason = "DEMO closed between two pages.";
      await post(ids[19]!, { status: "REJECTED", reason });
      const second = await page(`&cursor=${first.nextCursor}`);
      expect(second.items.slice(0, 2).map((row) => row.id)).toEqual(
        ids.slice(20),
      );
    } finally {
      await db.accountDeletionRequest.deleteMany({
        where: { id: { in: ids } },
      });
      await db.user.deleteMany({ where: { id: { in: people } } });
    }
  });

  it("refuses an admin's own request and lets the person cancel in progress", async () => {
    const own = await deletion("POST", "admin");
    expect((await post(own!.id, { status: "COMPLETED" })).status).toBe(403);
    await deletion("DELETE", "admin");

    const mine = await deletion("POST", "alice");
    await post(mine!.id, { status: "IN_PROGRESS" });
    expect((await deletion("DELETE", "alice"))?.status).toBe("CANCELLED");
  });
});
