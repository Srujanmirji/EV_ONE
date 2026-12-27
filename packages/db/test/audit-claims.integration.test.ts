import { randomUUID } from "node:crypto";
import { afterAll, expect, it, vi } from "vitest";
import { findClaimViolations, reportClaims } from "../src/audit-claims.js";
import type { $Enums, Prisma } from "../src/generated/client.js";
import { createDbClient } from "../src/index.js";
import { seedDemoCatalogue } from "../src/seed-demo.js";

if (!process.env.DATABASE_URL)
  throw new Error("Audit tests require a migrated disposable DATABASE_URL");
const db = createDbClient(process.env.DATABASE_URL);
afterAll(() => db.$disconnect());

/**
 * Always rolled back, so other test files never see these rows. Replica mode
 * skips the guard and foreign key triggers, which is the only way to build the
 * rows the guards are meant to prevent. Nothing is truncated: the database is
 * shared, so assert only on the ids a test made.
 */
async function rolledBack(
  run: (tx: Prisma.TransactionClient) => Promise<void>,
) {
  const rollback = new Error("rollback");
  await expect(
    db.$transaction(async (tx) => {
      await tx.$executeRaw`SET LOCAL session_replication_role = replica`;
      await run(tx);
      throw rollback;
    }),
  ).rejects.toBe(rollback);
}

const about = async (tx: Prisma.TransactionClient, ids: string[]) =>
  (await findClaimViolations(tx)).filter((f) => ids.includes(f.id));

const DAY = 86_400_000;

interface ListingOptions {
  isDemo?: boolean;
  reviewedVersion?: number;
  decision?: $Enums.ListingReviewDecision;
  expiresAt?: Date;
  partnerStatus?: $Enums.InspectionPartnerStatus;
  year?: number;
  signed?: boolean;
}

/** A published listing with its review and one approved badge. */
async function listing(
  tx: Prisma.TransactionClient,
  {
    isDemo = false,
    reviewedVersion = 2,
    decision = "APPROVE",
    expiresAt = new Date(Date.now() + DAY),
    partnerStatus = "ACTIVE",
    year = 2024,
    signed = true,
  }: ListingOptions = {},
) {
  const variantId = randomUUID();
  const { id } = await tx.listing.create({
    data: {
      sellerUserId: randomUUID(),
      variantId,
      slug: `demo-audit-${randomUUID()}`,
      year: 2024,
      odometerKm: 1,
      city: "DEMO City",
      askingPricePaise: 1n,
      ownershipCount: 1,
      conditionNotes: "DEMO synthetic condition.",
      status: "PUBLISHED",
      version: 3,
      isDemo,
      publishedAt: new Date(),
    },
  });
  await tx.listingReview.create({
    data: {
      listingId: id,
      listingVersion: reviewedVersion,
      reviewerId: randomUUID(),
      decision,
      ...(decision === "REJECT" ? { reason: "DEMO synthetic reason." } : {}),
      snapshot: {},
      requestId: randomUUID(),
    },
  });
  const partner = await tx.inspectionPartner.create({
    data: {
      name: "DEMO Audit Labs",
      publicKey: "demo",
      status: partnerStatus,
    },
  });
  const badge = await tx.listingVerification.create({
    data: {
      listingId: id,
      variantId,
      year,
      type: "BATTERY_INSPECTED",
      issuer: "DEMO issuer",
      method: "DEMO method",
      evidenceRef: "private/demo",
      inspectedOn: new Date(Date.now() - 30 * DAY),
      expiresAt,
      status: "APPROVED",
      approverId: randomUUID(),
      approvedAt: new Date(),
      // The database allows these three only together.
      ...(signed
        ? {
            partnerId: partner.id,
            reportPayload: randomUUID(),
            reportSignature: "demo",
          }
        : {}),
    },
  });
  return { id, badgeId: badge.id };
}

it("passes a clean catalogue and refuses writes afterwards", async () => {
  await rolledBack(async (tx) => {
    const brand = await tx.brand.create({
      data: {
        slug: `audit-clean-${randomUUID()}`,
        name: "Clean",
        status: "PUBLISHED",
      },
    });
    const clean = await listing(tx);
    const findings = await about(tx, [brand.id, clean.id, clean.badgeId]);
    expect(findings).toEqual([]);
    expect(reportClaims(findings, () => {})).toBe(0);
    await expect(tx.brand.delete({ where: { id: brand.id } })).rejects.toThrow(
      /read-only/,
    );
  });
});

it("names public demo rows, unreviewed listings and unsupported badges", async () => {
  await rolledBack(async (tx) => {
    const demo = { isDemo: true, status: "PUBLISHED" } as const;
    const slug = `demo-audit-${randomUUID()}`;
    const brand = await tx.brand.create({
      data: { ...demo, slug, name: "DEMO Brand" },
    });
    const model = await tx.evModel.create({
      data: {
        ...demo,
        brandId: brand.id,
        slug: "demo",
        name: "DEMO Model",
        vehicleType: "SCOOTER",
      },
    });
    const variant = await tx.evVariant.create({
      data: { ...demo, modelId: model.id, slug: "demo", name: "DEMO Variant" },
    });
    const dealer = await tx.dealerOrg.create({
      data: {
        displayName: "DEMO Dealer",
        city: "DEMO",
        status: "APPROVED",
        verifiedScope: "DEMO scope",
        verifiedAt: new Date(),
        verifiedUntil: new Date(Date.now() + DAY),
        verifiedById: randomUUID(),
      },
    });
    const category = await tx.productCategory.create({
      data: { name: "DEMO Category", slug, isDemo: true },
    });
    const product = await tx.product.create({
      data: {
        sku: slug,
        slug,
        name: "DEMO Product",
        description: "DEMO",
        categoryId: category.id,
        pricePaise: 1n,
        taxClass: "DEMO",
        active: true,
        isDemo: true,
      },
    });
    const article = await tx.article.create({
      data: {
        ownerId: randomUUID(),
        reviewerId: randomUUID(),
        reviewedAt: new Date(),
        publishedAt: new Date(),
        status: "PUBLISHED",
        slug,
        document: { slug, citations: ["DEMO"] },
      },
    });
    const demoListing = await listing(tx, { isDemo: true });
    const staleReview = await listing(tx, { reviewedVersion: 1 });
    const rejected = await listing(tx, { decision: "REJECT" });
    const badBadges = [
      await listing(tx, { year: 2023 }),
      await listing(tx, { signed: false }),
    ];
    // The public page already hides these, and revoking them cannot be undone.
    const hiddenBadges = [
      await listing(tx, { expiresAt: new Date(Date.now() - DAY) }),
      await listing(tx, { partnerStatus: "SUSPENDED" }),
    ];
    const listings = [
      demoListing,
      staleReview,
      rejected,
      ...badBadges,
      ...hiddenBadges,
    ];
    const ids = [
      ...[brand, model, variant, dealer, category, product, article].map(
        (row) => row.id,
      ),
      ...listings.flatMap((row) => [row.id, row.badgeId]),
    ];

    const findings = await about(tx, ids);
    const found = findings.map((f) => `${f.rule} ${f.model} ${f.id}`).sort();

    expect(found).toEqual(
      [
        `demo-published Brand ${brand.id}`,
        `demo-published EvModel ${model.id}`,
        `demo-published EvVariant ${variant.id}`,
        `demo-published DealerOrg ${dealer.id}`,
        `demo-published ProductCategory ${category.id}`,
        `demo-published Product ${product.id}`,
        `demo-published Article ${article.id}`,
        `demo-published Listing ${demoListing.id}`,
        `unreviewed-listing Listing ${staleReview.id}`,
        `unreviewed-listing Listing ${rejected.id}`,
        ...badBadges.map(
          (b) => `unsupported-badge ListingVerification ${b.badgeId}`,
        ),
        ...hiddenBadges.map(
          (b) => `hidden-badge ListingVerification ${b.badgeId}`,
        ),
      ].sort(),
    );

    // A note is printed and does not fail the run.
    const printed: string[] = [];
    const notes = findings.filter((f) => f.rule === "hidden-badge");
    expect(reportClaims(notes, (line) => printed.push(line))).toBe(0);
    expect(printed).toEqual([
      ...notes.map((f) => `note ${f.rule} ${f.model} ${f.id}`),
      "Claims audit: 0 violation(s).",
    ]);
  });
});

it("exits 1 on demo data and prints ids, not names", async () => {
  await seedDemoCatalogue(db, { NODE_ENV: "test" });
  const brand = await db.brand.findUniqueOrThrow({
    where: { slug: "demo-motors" },
  });
  const printed: string[] = [];
  const log = vi.spyOn(console, "log").mockImplementation((line: string) => {
    printed.push(line);
  });
  const before = process.exitCode;
  try {
    await import("../src/audit-claims-cli.js");
    expect(process.exitCode).toBe(1);
  } finally {
    process.exitCode = before;
    log.mockRestore();
  }
  const output = printed.join("\n");
  expect(output).toContain(brand.id);
  expect(output).not.toMatch(/DEMO|demo-motors|urban-hatch/);
});
