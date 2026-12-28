import { randomUUID } from "node:crypto";
import type { INestApplication } from "@nestjs/common";
import { beforeAll, afterAll, describe, it, expect } from "vitest";
import {
  CatalogueDraftListResponse,
  CatalogueDraftResponse,
} from "@evone/contracts";
import type { CatalogueDocument, CatalogueDraftView } from "@evone/contracts";
import type { Prisma } from "@evone/db";
import { createApp, API_PREFIX } from "../src/create-app.js";
import { loadConfig } from "../src/config/env.js";
import {
  seedSessions,
  sessionEnv,
  sessionHeaders,
  sessionIssuer,
} from "./session-fixture.js";
import { db, databaseUrl, run } from "./support.js";
import { catalogueDocument } from "./fixtures/catalogue-document.js";

let app: INestApplication, base: string;
const ids: Record<string, string> = {};
const actors = [
  ["editor", "EDITOR"],
  ["other", "EDITOR"],
  ["admin", "ADMIN"],
  ["admin2", "ADMIN"],
  ["seller", "USER"],
  ["moderator", "MODERATOR"],
] as const;
const NOTE = "DEMO the published value was wrong";
const STALE =
  "The published vehicle changed after this correction started. Start a new correction.";

const request = (
  path: string,
  method = "GET",
  body?: unknown,
  actor = "editor",
  requestId: string = randomUUID(),
) =>
  fetch(base + path, {
    method,
    headers: {
      ...sessionHeaders(`${run}_changes_${actor}`),
      "Content-Type": "application/json",
      "X-Request-ID": requestId,
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
const view = async (response: Response) => {
  expect(response.status).toBe(200);
  return CatalogueDraftResponse.parse(await response.json()).data;
};
const refused = async (
  response: Response,
  status: number,
  message?: string,
) => {
  expect(response.status).toBe(status);
  const body = (await response.json()) as { error: { message: string } };
  if (message) expect(body.error.message).toBe(message);
};
const post = (body: unknown, actor = "editor", requestId?: string) =>
  request("/admin/catalogue/drafts", "POST", body, actor, requestId);
const save = (
  draft: CatalogueDraftView,
  document: CatalogueDocument,
  actor = "editor",
) =>
  request(
    `/admin/catalogue/drafts/${draft.id}`,
    "PATCH",
    { version: draft.version, document },
    actor,
  );
const submit = (draft: CatalogueDraftView, actor = "editor") =>
  request(
    `/admin/catalogue/drafts/${draft.id}/submit`,
    "POST",
    { version: draft.version },
    actor,
  );
const review = (
  draft: CatalogueDraftView,
  actor = "admin",
  decision: "APPROVE" | "REJECT" = "APPROVE",
  requestId?: string,
) =>
  request(
    `/admin/catalogue/drafts/${draft.id}/review`,
    "POST",
    {
      version: draft.version,
      decision,
      reviewedSources: decision === "APPROVE",
      ...(decision === "REJECT" ? { reason: "DEMO not supported" } : {}),
    },
    actor,
    requestId,
  );
const status = async (path: string) => (await request(path)).status;

/** A model the editor proposed and an admin published, with two variants. */
async function published() {
  const document = catalogueDocument(randomUUID());
  const first = document.variants[0]!;
  document.variants.push({
    ...structuredClone(first),
    name: "DEMO Variant Two",
    slug: "demo-variant-two",
  });
  const draft = await view(await post({ document }));
  const approved = await view(
    await review(await view(await submit(draft, "editor"))),
  );
  const modelId = approved.modelId!;
  const variants = await db.evVariant.findMany({
    where: { modelId },
    orderBy: { slug: "asc" },
  });
  return {
    modelId,
    document,
    one: variants[0]!,
    two: variants[1]!,
    path: `/brands/${document.brand.slug}/models/${document.model.slug}`,
  };
}
const correct = async (modelId: string, actor = "editor") =>
  view(await post({ change: "CORRECTION", modelId, note: NOTE }, actor));
const archive = async (
  modelId: string,
  variantSlug = "demo-variant",
  actor = "editor",
) =>
  view(
    await post(
      { change: "ARCHIVE_VARIANT", modelId, variantSlug, note: NOTE },
      actor,
    ),
  );
/** Saves an edited copy of the draft's document and submits it. */
async function proposed(
  draft: CatalogueDraftView,
  edit: (document: CatalogueDocument) => void,
) {
  const document = structuredClone(draft.document);
  edit(document);
  return view(await submit(await view(await save(draft, document))));
}
/** A spec and its citation must land together: the guard checks at commit. */
const addSpec = (
  variantId: string,
  specs: { warrantyText: string } | { motorKw: number },
) =>
  db.$transaction(async (tx) => {
    await tx.evVariant.update({ where: { id: variantId }, data: specs });
    return tx.specSource.create({
      data: {
        variantId,
        fieldName: "motorKw" in specs ? "MOTOR_KW" : "WARRANTY",
        valueText: "DEMO added statement",
        sourceUrl: "https://example.com/synthetic-added",
        sourceKind: "OTHER",
        reviewerId: ids.admin!,
        reviewedAt: new Date(),
      },
    });
  });
const rename = (name: string) => (document: CatalogueDocument) => {
  document.model.name = name;
};

// Listings are written directly: the database triggers are what is under test.
async function asActor<T>(
  actor: string,
  write: (tx: Prisma.TransactionClient, requestId: string) => Promise<T>,
) {
  const requestId = randomUUID();
  return db.$transaction(
    async (tx) => {
      await tx.$queryRaw`SELECT set_config('evone.actor_id',${ids[actor]!},true),set_config('evone.request_id',${requestId},true)`;
      return write(tx, requestId);
    },
    { timeout: 15000 },
  );
}
async function listing(variantId: string, preferred?: "SCOOTER") {
  const asset = await db.mediaAsset.create({
    data: {
      ownerId: ids.seller!,
      contentType: "image/webp",
      sizeBytes: 12,
      expiresAt: new Date(Date.now() + 300000),
      status: "READY",
      objectKey: `ready/synthetic-${randomUUID()}.webp`,
    },
  });
  const row = await asActor("seller", (tx) =>
    tx.listing.create({
      data: {
        sellerUserId: ids.seller!,
        slug: `demo-${randomUUID()}`,
        variantId,
        ...(preferred ? { preferredVehicleType: preferred } : {}),
        year: 2024,
        odometerKm: 0,
        city: "DEMO City",
        askingPricePaise: 25000000n,
        ownershipCount: 1,
        conditionNotes: "DEMO synthetic notes",
      },
    }),
  );
  await asActor("seller", (tx) =>
    tx.listingMedia.create({
      data: {
        listingId: row.id,
        mediaAssetId: asset.id,
        position: 0,
        alt: "DEMO synthetic vehicle image",
      },
    }),
  );
  return row.id;
}
const submitListing = async (
  id: string,
  tx: Prisma.TransactionClient,
): Promise<void> => {
  const row = await tx.listing.findUniqueOrThrow({ where: { id } });
  await tx.listing.update({
    where: { id },
    data: { status: "PENDING_REVIEW", version: row.version + 1 },
  });
};
async function approveListing(id: string) {
  const row = await db.listing.findUniqueOrThrow({ where: { id } });
  await asActor("moderator", (tx, requestId) =>
    tx.listingReview.create({
      data: {
        listingId: id,
        listingVersion: row.version,
        reviewerId: ids.moderator!,
        decision: "APPROVE",
        snapshot: {},
        requestId,
      },
    }),
  );
}
/** Resolves once this many other backends are waiting for a row lock. */
async function lockWaiters(count: number) {
  for (let attempt = 0; attempt < 200; attempt++) {
    const [row] = await db.$queryRaw<{ waiting: bigint }[]>`
      SELECT count(*) AS waiting FROM pg_stat_activity
      WHERE datname = current_database() AND wait_event_type = 'Lock'`;
    if (row!.waiting >= BigInt(count)) return;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error("The approvals never waited for the held lock");
}

beforeAll(async () => {
  await seedSessions(db, ...actors.map(([actor]) => `${run}_changes_${actor}`));
  app = await createApp({
    db,
    config: loadConfig({
      ...sessionEnv,
      DATABASE_URL: databaseUrl,
      REDIS_URL: "redis://127.0.0.1:6379",
    }),
  });
  await app.listen(0, "127.0.0.1");
  base = `${await app.getUrl()}/${API_PREFIX}`;
  for (const [actor, role] of actors) {
    const user = await db.user.create({
      data: {
        authIssuer: sessionIssuer,
        authProviderId: `${run}_changes_${actor}`,
        status: "ACTIVE",
        roles: { create: { role, scopeType: "GLOBAL" } },
      },
    });
    ids[actor] = user.id;
  }
});
afterAll(async () => {
  await app?.close();
  await db.$disconnect();
});

it("still names the field that is wrong in a new entry", async () => {
  const document = catalogueDocument(randomUUID());
  const response = await post({
    document: { ...document, brand: { ...document.brand, name: 5 } },
  });
  expect(response.status).toBe(400);
  expect(await response.json()).toMatchObject({
    error: {
      fields: {
        "document.brand.name":
          "Invalid input: expected string, received number",
      },
    },
  });
});

describe("corrections", () => {
  it("change the public record only after a different admin approves", async () => {
    const car = await published();
    // Unsourced columns a correction must leave alone.
    const releaseDate = new Date("2026-05-01");
    await db.evModel.update({
      where: { id: car.modelId },
      data: { availabilityStatus: "UPCOMING", releaseDate },
    });
    const two = await addSpec(car.two.id, {
      warrantyText: "DEMO warranty to clear",
    });
    const draft = await correct(car.modelId);
    expect(draft).toMatchObject({
      kind: "CORRECTION",
      status: "DRAFT",
      modelId: car.modelId,
      changeNote: NOTE,
      isOwner: true,
    });
    expect(draft.baseDocument).toEqual(draft.document);
    expect(draft.document.model).toMatchObject({
      availability: "UNKNOWN",
      releaseDate: null,
    });
    const name = `DEMO Corrected ${randomUUID()}`;
    const submitted = await proposed(draft, (document) => {
      document.model.name = name;
      const [one, second] = document.variants;
      one!.name = "DEMO Variant Corrected";
      one!.specs.batteryKwh = 2.55;
      one!.specs.claimedRange = { km: 101, standard: "MIDC" };
      one!.sources = [
        {
          ...one!.sources[0]!,
          fieldName: "CLAIMED_RANGE",
          sourceUrl: "https://example.com/synthetic-range",
        },
        {
          ...one!.sources[0]!,
          sourceUrl: "https://example.com/synthetic-corrected",
          effectiveAt: "2026-04-01",
        },
      ];
      second!.specs.warrantyText = null;
      second!.sources = second!.sources.filter(
        (source) => source.fieldName !== "WARRANTY",
      );
    });
    const before = await (await request(car.path)).text();
    expect(before).not.toContain(name);
    const sources = () =>
      db.specSource.findMany({ where: { variantId: car.one.id } });
    expect(await sources()).toHaveLength(1);

    // The owning editor cannot approve; another editor cannot even see it.
    await refused(await review(submitted, "editor"), 403);
    await refused(await review(submitted, "other"), 404);
    const approved = await view(await review(submitted));
    expect(approved).toMatchObject({
      status: "PUBLISHED",
      modelId: car.modelId,
      kind: "CORRECTION",
    });
    expect(await (await request(car.path)).text()).toContain(name);
    const page = await (await request(`/variants/${car.one.id}`)).text();
    expect(page).toContain("synthetic-corrected");
    expect(page).not.toContain("synthetic-battery");

    const one = await db.evVariant.findUniqueOrThrow({
      where: { id: car.one.id },
    });
    expect(one).toMatchObject({
      name: "DEMO Variant Corrected",
      claimedRangeKm: 101,
      rangeStandard: "MIDC",
      status: "PUBLISHED",
    });
    expect(Number(one.batteryKwh)).toBe(2.55);
    expect(await sources()).toHaveLength(2);
    expect((await sources()).map((s) => s.reviewerId)).toEqual([
      ids.admin,
      ids.admin,
    ]);
    expect(
      (await db.evVariant.findUniqueOrThrow({ where: { id: car.two.id } }))
        .warrantyText,
    ).toBeNull();
    expect(
      await db.specSource.findUnique({ where: { id: two.id } }),
    ).toBeNull();
    expect(
      await db.evModel.findUniqueOrThrow({ where: { id: car.modelId } }),
    ).toMatchObject({ availabilityStatus: "UPCOMING", releaseDate });
    const list = CatalogueDraftListResponse.parse(
      await (await request("/admin/catalogue/drafts")).json(),
    ).data;
    expect(list.items.find((item) => item.id === draft.id)?.kind).toBe(
      "CORRECTION",
    );
  });

  it("need a published model the proposer may change and a second admin", async () => {
    const car = await published();
    const requestId = randomUUID();
    await refused(
      await post(
        { change: "CORRECTION", modelId: car.modelId, note: NOTE },
        "other",
        requestId,
      ),
      404,
      "Published vehicle not found",
    );
    expect(
      await db.auditEvent.findFirst({ where: { requestId } }),
    ).toMatchObject({ outcome: "DENIED", action: "CATALOGUE_WRITE" });
    await refused(
      await post(
        { change: "CORRECTION", modelId: randomUUID(), note: NOTE },
        "admin",
      ),
      404,
    );
    await refused(
      await post({ change: "CORRECTION", modelId: car.modelId, note: "short" }),
      400,
    );
    const own = await correct(car.modelId, "admin");
    const edited = structuredClone(own.document);
    edited.model.name = `DEMO Admin ${randomUUID()}`;
    const submitted = await view(
      await submit(await view(await save(own, edited, "admin")), "admin"),
    );
    await refused(await review(submitted, "admin"), 403);
    await view(await review(submitted, "admin2"));
  });

  it("refuse a no-op, a changed identity and a missing citation", async () => {
    const car = await published();
    const draft = await correct(car.modelId);
    await refused(
      await submit(draft),
      409,
      "Change something before submitting this correction.",
    );
    for (const change of [
      (d: CatalogueDocument) => (d.brand.name = "DEMO Another Brand"),
      (d: CatalogueDocument) => (d.brand.slug = "demo-another-brand"),
      (d: CatalogueDocument) => (d.model.slug = "demo-another-model"),
      (d: CatalogueDocument) => (d.variants[0]!.slug = "demo-renamed"),
      (d: CatalogueDocument) => d.variants.pop(),
      (d: CatalogueDocument) =>
        d.variants.push({ ...d.variants[0]!, slug: "demo-added" }),
      (d: CatalogueDocument) => d.variants.reverse(),
    ]) {
      const document = structuredClone(draft.document);
      change(document);
      await refused(
        await save(draft, document),
        409,
        "A correction cannot change the brand, web addresses or list of variants.",
      );
    }
    const unsourced = structuredClone(draft.document);
    unsourced.variants[0]!.specs.motorKw = 3;
    const saved = await view(await save(draft, unsourced));
    await refused(
      await submit(saved),
      400,
      "Add a citation for every stated specification",
    );
  });

  it("treat reordered citations as no change", async () => {
    const car = await published();
    await addSpec(car.one.id, { motorKw: 3 });
    const draft = await correct(car.modelId);
    const document = structuredClone(draft.document);
    document.variants[0]!.sources.reverse();
    await refused(
      await submit(await view(await save(draft, document))),
      409,
      "Change something before submitting this correction.",
    );
  });

  it("let the first of two win and still allow rejecting the stale one", async () => {
    const car = await published();
    const first = await proposed(
      await correct(car.modelId),
      rename(`DEMO First ${randomUUID()}`),
    );
    const second = await proposed(
      await correct(car.modelId),
      rename(`DEMO Second ${randomUUID()}`),
    );
    await view(await review(first));
    await refused(await review(second), 409, STALE);
    expect((await view(await review(second, "admin", "REJECT"))).status).toBe(
      "REJECTED",
    );
  });

  it("audit one approval and one denial for simultaneous approvals", async () => {
    const car = await published();
    const drafts: CatalogueDraftView[] = [];
    for (const label of ["Left", "Right"])
      drafts.push(
        await proposed(
          await correct(car.modelId),
          rename(`DEMO ${label} ${randomUUID()}`),
        ),
      );
    const requestIds = [randomUUID(), randomUUID()];
    // Holding the variants makes both approvals queue at once: without their
    // own lock, each would pass its checks and both would publish.
    let approvals: Promise<Response>[] = [];
    await db.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM ev_variants WHERE model_id = ${car.modelId}::uuid FOR UPDATE`;
        approvals = [
          review(drafts[0]!, "admin", "APPROVE", requestIds[0]),
          review(drafts[1]!, "admin2", "APPROVE", requestIds[1]),
        ];
        await lockWaiters(2);
      },
      { timeout: 15000 },
    );
    const responses = await Promise.all(approvals);
    expect(responses.map((r) => r.status).sort()).toEqual([200, 409]);
    const audits = await db.auditEvent.findMany({
      where: { requestId: { in: requestIds } },
    });
    expect(audits.map((row) => row.outcome).sort()).toEqual([
      "ALLOWED",
      "DENIED",
    ]);
  });

  it("go stale when the database is changed directly", async () => {
    const car = await published();
    const draft = await proposed(
      await correct(car.modelId),
      rename(`DEMO Stale ${randomUUID()}`),
    );
    await db.evVariant.update({
      where: { id: car.two.id },
      data: { name: "DEMO Changed directly" },
    });
    await refused(await review(draft), 409, STALE);
  });

  it("change the vehicle type when no listing states a preferred one", async () => {
    const car = await published();
    await listing(car.one.id);
    const draft = await proposed(await correct(car.modelId), (document) => {
      document.model.vehicleType = "CAR";
    });
    await view(await review(draft));
    expect(
      await db.evModel.findUniqueOrThrow({ where: { id: car.modelId } }),
    ).toMatchObject({ vehicleType: "CAR" });
  });

  it("keep the vehicle type while a listing states a preferred one", async () => {
    const car = await published();
    await listing(car.two.id, "SCOOTER");
    const draft = await correct(car.modelId);
    const retyped = structuredClone(draft.document);
    retyped.model.vehicleType = "CAR";
    const saved = await view(await save(draft, retyped));
    const message =
      "The vehicle type cannot change while a used listing states a preferred type on this model.";
    await refused(await submit(saved), 409, message);
    // An archived variant's listings still count.
    await db.evVariant.update({
      where: { id: car.two.id },
      data: { status: "ARCHIVED" },
    });
    const later = await correct(car.modelId);
    const document = structuredClone(later.document);
    document.model.vehicleType = "CAR";
    await refused(
      await submit(await view(await save(later, document))),
      409,
      message,
    );
  });

  it("refuse a document whose identity was changed behind the editor", async () => {
    const car = await published();
    await view(
      await review(
        await view(
          await submit(await archive(car.modelId, "demo-variant-two")),
        ),
      ),
    );
    const draft = await proposed(
      await correct(car.modelId),
      rename(`DEMO Retargeted ${randomUUID()}`),
    );
    // A direct write swaps in the archived sibling's web address.
    const document = structuredClone(draft.document);
    document.variants[0]!.slug = "demo-variant-two";
    document.variants[0]!.name = "DEMO Overwritten";
    await db.catalogueDraft.update({
      where: { id: draft.id },
      data: { document },
    });
    await refused(
      await review(draft),
      409,
      "A correction cannot change the brand, web addresses or list of variants.",
    );
    expect(
      await db.evVariant.findUniqueOrThrow({ where: { id: car.two.id } }),
    ).toMatchObject({ name: "DEMO Variant Two" });
  });

  it("put the kind and note in the owner's data export", async () => {
    const car = await published();
    const draft = await correct(car.modelId);
    const response = await request("/me/export");
    expect(response.status).toBe(200);
    const { data } = (await response.json()) as {
      data: { catalogueDrafts: { id: string }[] };
    };
    expect(data.catalogueDrafts.find((d) => d.id === draft.id)).toMatchObject({
      kind: "CORRECTION",
      changeNote: NOTE,
    });
  });
});

describe("archiving a variant", () => {
  it("hides only that variant, after approval", async () => {
    const car = await published();
    const draft = await archive(car.modelId);
    expect(draft).toMatchObject({
      kind: "ARCHIVE_VARIANT",
      modelId: car.modelId,
      baseDocument: null,
      changeNote: NOTE,
    });
    expect(draft.document.variants.map((v) => v.slug)).toEqual([
      "demo-variant",
    ]);
    await refused(
      await save(draft, draft.document),
      409,
      "An archive request cannot be edited.",
    );
    const submitted = await view(await submit(draft));
    expect(await status(`/variants/${car.one.id}`)).toBe(200);
    // The owning editor cannot approve; another editor cannot even see it.
    await refused(await review(submitted, "editor"), 403);
    await refused(await review(submitted, "other"), 404);
    await view(await review(submitted));

    expect(await status(`/variants/${car.one.id}`)).toBe(404);
    expect(
      await status(`/compare?variantIds=${car.one.id},${car.two.id}`),
    ).toBe(404);
    expect(await status(`/variants/${car.two.id}`)).toBe(200);
    const page = await (await request(car.path)).text();
    expect(page).not.toContain(car.one.id);
    expect(page).toContain(car.two.id);
    expect(
      await db.evVariant.findUniqueOrThrow({ where: { id: car.one.id } }),
    ).toMatchObject({ status: "ARCHIVED" });
    expect(
      await db.specSource.count({ where: { variantId: car.one.id } }),
    ).toBe(1);

    await refused(
      await post({
        change: "ARCHIVE_VARIANT",
        modelId: car.modelId,
        variantSlug: "demo-variant",
        note: NOTE,
      }),
      409,
      "That variant is not published.",
    );
    const correction = await proposed(
      await correct(car.modelId),
      rename(`DEMO After archive ${randomUUID()}`),
    );
    expect(correction.document.variants).toHaveLength(1);
    await view(await review(correction));

    // With no variant left there is nothing a correction can describe.
    await view(
      await review(
        await view(
          await submit(await archive(car.modelId, "demo-variant-two")),
        ),
      ),
    );
    await refused(
      await post({ change: "CORRECTION", modelId: car.modelId, note: NOTE }),
      409,
      "This vehicle cannot be corrected here.",
    );
  });

  it("is refused once the variant it describes has changed", async () => {
    const car = await published();
    const removal = await view(await submit(await archive(car.modelId)));
    const fix = await proposed(await correct(car.modelId), (document) => {
      document.variants[0]!.name = "DEMO Corrected Variant";
    });
    await view(await review(fix));
    await refused(
      await review(removal),
      409,
      "The published vehicle changed after this archive request started. Start a new archive request.",
    );
    expect(await status(`/variants/${car.one.id}`)).toBe(200);
    expect((await view(await review(removal, "admin", "REJECT"))).status).toBe(
      "REJECTED",
    );
  });

  it("never archives a variant of another model", async () => {
    const car = await published();
    const another = await published();
    const real = await archive(car.modelId);
    // Only a direct write can pair one model with another model's variant.
    const row = await db.catalogueDraft.create({
      data: {
        ownerId: ids.editor!,
        kind: "ARCHIVE_VARIANT",
        status: "IN_REVIEW",
        modelId: car.modelId,
        variantId: another.one.id,
        changeNote: NOTE,
        document: real.document,
      },
    });
    await refused(
      await review({ ...real, id: row.id, version: row.version }),
      409,
      "That variant is not published.",
    );
    expect(
      await db.evVariant.findUniqueOrThrow({ where: { id: another.one.id } }),
    ).toMatchObject({ status: "PUBLISHED" });
  });

  it("is final once rejected", async () => {
    const car = await published();
    const rejected = await view(
      await review(
        await view(await submit(await archive(car.modelId))),
        "admin",
        "REJECT",
      ),
    );
    await refused(await save(rejected, rejected.document), 409);
    await refused(await submit(rejected), 409);
  });

  it("is refused while used listings are pending or published", async () => {
    const car = await published();
    const early = await view(await submit(await archive(car.modelId)));
    const pending = await listing(car.one.id);
    await asActor("seller", (tx) => submitListing(pending, tx));
    const one =
      "1 used listing still uses this variant. It must be sold, withdrawn or rejected first.";
    await refused(await review(early), 409, one);
    await refused(await submit(await archive(car.modelId)), 409, one);
    await approveListing(pending);
    const second = await listing(car.one.id);
    await asActor("seller", (tx) => submitListing(second, tx));
    await refused(
      await review(early),
      409,
      "2 used listings still use this variant. They must be sold, withdrawn or rejected first.",
    );
  });

  it("waits for a listing being submitted and then refuses", async () => {
    const car = await published();
    const draft = await view(await submit(await archive(car.modelId)));
    const id = await listing(car.one.id);
    let approval: Promise<Response> | undefined;
    await asActor("seller", async (tx) => {
      await submitListing(id, tx);
      approval = review(draft);
      await lockWaiters(1);
    });
    await refused(await approval!, 409);
    expect(
      await db.evVariant.findUniqueOrThrow({ where: { id: car.one.id } }),
    ).toMatchObject({ status: "PUBLISHED" });
  });

  it("never lets both an archive and a listing submission through", async () => {
    const car = await published();
    const draft = await view(await submit(await archive(car.modelId)));
    const id = await listing(car.one.id);
    const [approval, submission] = await Promise.allSettled([
      review(draft),
      asActor("seller", (tx) => submitListing(id, tx)),
    ]);
    expect(approval.status).toBe("fulfilled");
    const archived =
      approval.status === "fulfilled" && approval.value.status === 200;
    expect(submission.status).toBe(archived ? "rejected" : "fulfilled");
  });
});
