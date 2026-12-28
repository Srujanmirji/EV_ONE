import { randomUUID } from "node:crypto";
import { beforeAll, afterAll, it, expect } from "vitest";
import { createDbClient } from "../src/index.js";
const url = process.env.DATABASE_URL;
if (!url)
  throw new Error(
    "Catalogue draft tests need a migrated disposable DATABASE_URL",
  );
const db = createDbClient(url);
let owner: string, reviewer: string, modelId: string;
beforeAll(async () => {
  owner = (
    await db.user.create({
      data: {
        authIssuer: "https://draft-db.clerk.accounts.dev",
        authProviderId: randomUUID(),
      },
    })
  ).id;
  reviewer = (
    await db.user.create({
      data: {
        authIssuer: "https://draft-db.clerk.accounts.dev",
        authProviderId: randomUUID(),
      },
    })
  ).id;
  const brand = await db.brand.create({
    data: {
      name: "DEMO Draft Brand",
      slug: `demo-draft-${randomUUID()}`,
      isDemo: true,
      status: "PUBLISHED",
    },
  });
  modelId = (
    await db.evModel.create({
      data: {
        brandId: brand.id,
        name: "DEMO Draft Model",
        slug: "demo-model",
        vehicleType: "SCOOTER",
        isDemo: true,
        status: "PUBLISHED",
      },
    })
  ).id;
});
afterAll(async () => {
  await db.$disconnect();
});
it("defaults to private draft and enforces valid review/state relationships", async () => {
  const input = { ownerId: owner, document: { synthetic: true } };
  expect(await db.catalogueDraft.create({ data: input })).toMatchObject({
    version: 1,
    status: "DRAFT",
    modelId: null,
    reviewerId: null,
  });
  for (const patch of [
    { version: 0 },
    {
      status: "REJECTED" as const,
      reviewerId: reviewer,
      reviewedAt: new Date(),
    },
    {
      status: "PUBLISHED" as const,
      reviewerId: owner,
      reviewedAt: new Date(),
      modelId,
    },
    {
      status: "PUBLISHED" as const,
      reviewerId: reviewer,
      reviewedAt: new Date(),
    },
  ])
    await expect(
      db.catalogueDraft.create({ data: { ...input, ...patch } }),
    ).rejects.toThrow(/catalogue_draft_state/);
});
it("retains published snapshot and model/actor references; destructive probes always roll back", async () => {
  const snapshot = await db.catalogueDraft.create({
    data: {
      ownerId: owner,
      document: { synthetic: true },
      status: "PUBLISHED",
      reviewerId: reviewer,
      reviewedAt: new Date(),
      modelId,
    },
  });
  await expect(
    db.$transaction(async (tx) => {
      await tx.catalogueDraft.update({
        where: { id: snapshot.id },
        data: { version: 2 },
      });
      throw new Error("Unexpected mutation; roll back");
    }),
  ).rejects.toThrow(/immutable/);
  await expect(
    db.$transaction(async (tx) => {
      await tx.catalogueDraft.delete({ where: { id: snapshot.id } });
      throw new Error("Unexpected deletion; roll back");
    }),
  ).rejects.toThrow(/immutable/);
  expect(
    await db.catalogueDraft.findUnique({ where: { id: snapshot.id } }),
  ).toMatchObject({ version: 1, modelId });
  await expect(db.user.delete({ where: { id: reviewer } })).rejects.toThrow();
  await expect(db.evModel.delete({ where: { id: modelId } })).rejects.toThrow();
});
it("rolls back draft creation when audit insert fails", async () => {
  const id = randomUUID();
  await expect(
    db.$transaction(async (tx) => {
      await tx.catalogueDraft.create({
        data: { id, ownerId: owner, document: { synthetic: true } },
      });
      await tx.auditEvent.create({
        data: {
          actorUserId: randomUUID(),
          scope: "ACCOUNT",
          scopeId: owner,
          resourceId: id,
          action: "CATALOGUE_WRITE",
          outcome: "ALLOWED",
          requestId: randomUUID(),
        },
      });
    }),
  ).rejects.toThrow();
  expect(await db.catalogueDraft.findUnique({ where: { id } })).toBeNull();
});

/** Valid column sets for the two kinds that change a published model. */
async function changes() {
  const variant = await db.evVariant.create({
    data: {
      modelId,
      name: "DEMO Draft Variant",
      slug: `demo-variant-${randomUUID()}`,
      isDemo: true,
    },
  });
  const common = {
    ownerId: owner,
    document: { synthetic: true },
    modelId,
    changeNote: "DEMO reason for the change",
  };
  return {
    variantId: variant.id,
    correction: {
      ...common,
      kind: "CORRECTION" as const,
      baseDocument: { synthetic: true },
    },
    archive: {
      ...common,
      kind: "ARCHIVE_VARIANT" as const,
      variantId: variant.id,
    },
  };
}
it("refuses column combinations that do not fit the proposal kind", async () => {
  const { variantId, correction, archive } = await changes();
  const plain = { ownerId: owner, document: { synthetic: true } };
  expect(await db.catalogueDraft.create({ data: plain })).toMatchObject({
    kind: "NEW",
    variantId: null,
    baseDocument: null,
    changeNote: null,
  });
  for (const data of [correction, archive])
    expect(await db.catalogueDraft.create({ data })).toMatchObject({
      status: "DRAFT",
      modelId,
    });
  const without = <T extends object>(row: T, key: keyof T) => {
    const copy = { ...row };
    delete copy[key];
    return copy;
  };
  for (const data of [
    { ...plain, changeNote: correction.changeNote },
    { ...plain, baseDocument: { synthetic: true } },
    { ...plain, variantId },
    { ...plain, modelId },
    without(correction, "modelId"),
    without(correction, "baseDocument"),
    without(correction, "changeNote"),
    { ...correction, changeNote: "  short    " },
    { ...correction, baseDocument: [] },
    { ...correction, variantId },
    without(archive, "modelId"),
    without(archive, "variantId"),
    without(archive, "changeNote"),
    { ...archive, baseDocument: { synthetic: true } },
  ])
    await expect(db.catalogueDraft.create({ data })).rejects.toThrow(
      /catalogue_draft_(state|change)/,
    );
});
it("never lets a change proposal be self-approved or pointed elsewhere", async () => {
  const { correction, archive } = await changes();
  const other = await changes();
  const rows = [
    await db.catalogueDraft.create({ data: correction }),
    await db.catalogueDraft.create({ data: archive }),
  ];
  const otherModel = await db.evModel.create({
    data: {
      brandId: (await db.evModel.findUniqueOrThrow({ where: { id: modelId } }))
        .brandId,
      name: "DEMO Other Model",
      slug: `demo-other-${randomUUID()}`,
      vehicleType: "SCOOTER",
      isDemo: true,
    },
  });
  for (const { id } of rows) {
    for (const status of ["REJECTED", "PUBLISHED"] as const)
      await expect(
        db.catalogueDraft.update({
          where: { id },
          data: {
            status,
            reviewerId: owner,
            reviewedAt: new Date(),
            reviewReason: status === "REJECTED" ? "DEMO self review" : null,
          },
        }),
      ).rejects.toThrow(/catalogue_draft_state/);
    // Swapping the owner first would otherwise allow the same person through.
    for (const data of [
      { ownerId: reviewer },
      { kind: "NEW" as const },
      { modelId: otherModel.id },
      { changeNote: "DEMO a different reason" },
      { baseDocument: { replaced: true } },
      { variantId: other.variantId },
    ])
      await expect(
        db.catalogueDraft.update({ where: { id }, data }),
      ).rejects.toThrow(/cannot change its owner or target/);
  }
  await expect(
    db.catalogueDraft.update({
      where: { id: rows[1]!.id },
      data: { document: { replaced: true } },
    }),
  ).rejects.toThrow(/cannot change its owner or target/);
  expect(
    await db.catalogueDraft.update({
      where: { id: rows[0]!.id },
      data: { document: { corrected: true } },
    }),
  ).toMatchObject({ document: { corrected: true } });
  for (const { id } of rows)
    expect(
      await db.catalogueDraft.update({
        where: { id },
        data: {
          status: "PUBLISHED",
          reviewerId: reviewer,
          reviewedAt: new Date(),
        },
      }),
    ).toMatchObject({ status: "PUBLISHED", modelId });
});
