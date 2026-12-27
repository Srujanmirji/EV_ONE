import { randomUUID } from "node:crypto";
import { beforeAll, afterAll, it, expect } from "vitest";
import type { ArticleView } from "@evone/contracts";
import {
  PublicListingDetailResponse,
  PublicListingListResponse,
  PublicProductDetailResponse,
  ModelListResponse,
} from "@evone/contracts";
import type { CatalogueDraftView, SellerListing } from "@evone/contracts";
import { loadConfig } from "../src/config/env.js";
import { CatalogueEditorService } from "../src/catalogue/catalogue-editor.service.js";
import { ListingService } from "../src/marketplace/listing.service.js";
import { ProductAdminService } from "../src/marketplace/product-admin.service.js";
import { MediaStorage } from "../src/media/storage.js";
import { ListingModerationService } from "../src/marketplace/listing-moderation.service.js";
import { db, databaseUrl, run, startApi } from "./support.js";
import { catalogueDocument } from "./fixtures/catalogue-document.js";
import { ArticleEditorService } from "../src/editorial/article-editor.service.js";
import { DealerService } from "../src/marketplace/dealer.service.js";
import { articleDocument } from "./fixtures/article-document.js";

// Sign-in does not run in production yet, so writes call the services with a
// production config and reads go through the production HTTP app.
const config = (NODE_ENV: "test" | "production") =>
  loadConfig({
    NODE_ENV,
    DATABASE_URL: databaseUrl,
    REDIS_URL: "redis://127.0.0.1:6379",
  });
const services = (env: "test" | "production") => ({
  editor: new CatalogueEditorService(db, config(env)),
  listings: new ListingService(db, config(env)),
});
const prodWrite = services("production");
const testWrite = services("test");
const moderation = new ListingModerationService(
  db,
  undefined as never, // media is disabled, so storage is never touched
  config("test"),
);
const issuer = "https://real-records.example.test";
const actor = (name: string) => ({ issuer, subject: `${run}_${name}` });
const userIds: Record<string, string> = {};
let prod: Awaited<ReturnType<typeof startApi>>;
const listed: string[] = [];
const brandSlugs: string[] = [];

beforeAll(async () => {
  prod = await startApi("production");
  for (const [name, role] of [
    ["seller", "USER"],
    ["moderator", "MODERATOR"],
    ["editor", "EDITOR"],
    ["admin", "ADMIN"],
  ] as const) {
    const user = await db.user.create({
      data: {
        authIssuer: issuer,
        authProviderId: actor(name).subject,
        status: "ACTIVE",
        roles: { create: { role, scopeType: "GLOBAL" } },
      },
    });
    userIds[name] = user.id;
  }
});

afterAll(async () => {
  // Real rows left PUBLISHED would leak into other suites' production reads.
  for (const id of listed)
    await testWrite.listings.run(actor("seller"), randomUUID(), {
      kind: "status",
      id,
      action: "ARCHIVE",
      version: (await db.listing.findUniqueOrThrow({ where: { id } })).version,
    });
  const brand = { slug: { in: brandSlugs } };
  await db.evVariant.updateMany({
    where: { model: { brand } },
    data: { status: "ARCHIVED" },
  });
  await db.evModel.updateMany({
    where: { brand },
    data: { status: "ARCHIVED" },
  });
  await db.brand.updateMany({ where: brand, data: { status: "ARCHIVED" } });
  await prod.app.close();
});

function document(tag: string) {
  const doc = catalogueDocument(tag);
  doc.brand = { name: `Brand ${tag}`, slug: `${run}-brand-${tag}` };
  doc.model = { ...doc.model, name: `Model ${tag}`, slug: `${run}-m-${tag}` };
  brandSlugs.push(doc.brand.slug);
  return doc;
}

async function publish(
  write: typeof prodWrite,
  doc: ReturnType<typeof document>,
) {
  const call = async (
    who: string,
    command: Parameters<CatalogueEditorService["run"]>[2],
  ) =>
    (await write.editor.run(actor(who), randomUUID(), command))
      .data as CatalogueDraftView;
  const draft = await call("editor", { kind: "create", document: doc });
  await call("editor", { kind: "submit", id: draft.id, version: 1 });
  const done = await call("admin", {
    kind: "review",
    id: draft.id,
    version: 2,
    decision: "APPROVE",
    reviewedSources: true,
  });
  const model = await db.evModel.findUniqueOrThrow({
    where: { id: done.modelId! },
    include: { brand: true, variants: true },
  });
  return { model, variantId: model.variants[0]!.id };
}

async function seller(
  write: typeof prodWrite,
  command: Parameters<ListingService["run"]>[2],
) {
  return (await write.listings.run(actor("seller"), randomUUID(), command))
    .data as SellerListing;
}

const fields = (variantId: string) => ({
  preferredVehicleType: "SCOOTER" as const,
  variantId,
  year: 2024,
  odometerKm: 100,
  ownershipCount: 1,
  city: "Test City",
  askingPricePaise: "25000000",
  conditionNotes: "Synthetic condition notes.",
});

async function publishListing(write: typeof prodWrite, variantId: string) {
  let row = await seller(write, { kind: "create" });
  const { id } = row;
  row = await seller(write, {
    kind: "save",
    id,
    version: row.version,
    fields: fields(variantId),
  });
  const asset = await db.mediaAsset.create({
    data: {
      ownerId: userIds.seller!,
      contentType: "image/webp",
      sizeBytes: 128,
      status: "READY",
      objectKey: `ready/synthetic-${randomUUID()}.webp`,
      expiresAt: new Date(Date.now() + 300_000),
    },
  });
  row = await seller(write, {
    kind: "attach",
    id,
    version: row.version,
    mediaAssetId: asset.id,
    alt: "Synthetic front angle",
  });
  row = await seller(write, {
    kind: "submit",
    id,
    version: row.version,
    sellerDeclaration: true,
  });
  await moderation.run(actor("moderator"), randomUUID(), {
    kind: "approve",
    id,
    version: row.version,
  });
  listed.push(id);
  return row;
}

const listings = async (brandSlug: string) =>
  PublicListingListResponse.parse(
    await (await prod.get(`/listings?brandSlug=${brandSlug}`)).json(),
  ).data;

it("stores articles and dealers created in production as real", async () => {
  const article = (
    await new ArticleEditorService(db, config("production")).run(
      actor("editor"),
      randomUUID(),
      { kind: "create", document: articleDocument(`real-${run}`) },
    )
  ).data as ArticleView;
  const dealer = (
    await new DealerService(db, config("production")).run(
      actor("seller"),
      randomUUID(),
      {
        kind: "apply",
        legalName: "Synthetic Motors Private Limited",
        displayName: "Synthetic Motors",
        city: "Test City",
        contactPhone: "9000000000",
      },
    )
  ).data as { dealerId: string };
  expect(
    await db.article.findUniqueOrThrow({ where: { id: article.id } }),
  ).toMatchObject({ isDemo: false });
  expect(
    await db.dealerOrg.findUniqueOrThrow({ where: { id: dealer.dealerId } }),
  ).toMatchObject({ isDemo: false });
});

it("shows catalogue entries and listings created in production", async () => {
  const doc = document("real");
  const { model, variantId } = await publish(prodWrite, doc);
  expect([model.isDemo, model.brand.isDemo, model.variants[0]!.isDemo]).toEqual(
    [false, false, false],
  );

  const row = await publishListing(prodWrite, variantId);
  expect(row.slug).toBe(`ev-${row.id}`);

  expect(await listings(doc.brand.slug)).toMatchObject([
    { id: row.id, slug: row.slug, isDemo: false },
  ]);
  const detail = await prod.get(`/used-evs/${row.slug}`);
  expect(
    PublicListingDetailResponse.parse(await detail.json()).data.isDemo,
  ).toBe(false);
  const models = ModelListResponse.parse(
    await (await prod.get("/models?limit=50")).json(),
  ).data;
  expect(
    (await prod.get(`/brands/${doc.brand.slug}/models/${doc.model.slug}`))
      .status,
    JSON.stringify(models.map((m) => m.slug)),
  ).toBe(200);
});

it("keeps rows created outside production demo and hidden", async () => {
  const doc = document("demo");
  const { model, variantId } = await publish(testWrite, doc);
  expect(model.isDemo && model.brand.isDemo).toBe(true);
  const row = await publishListing(testWrite, variantId);
  expect(row.slug).toBe(`demo-${row.id}`);

  expect(await listings(doc.brand.slug)).toEqual([]);
  expect((await prod.get(`/used-evs/${row.slug}`)).status).toBe(404);
  expect(
    (await prod.get(`/brands/${doc.brand.slug}/models/${doc.model.slug}`))
      .status,
  ).toBe(404);

  // Production neither builds on demo catalogue rows nor relabels them.
  const draft = await seller(prodWrite, { kind: "create" });
  await expect(
    seller(prodWrite, {
      kind: "save",
      id: draft.id,
      version: draft.version,
      fields: fields(variantId),
    }),
  ).rejects.toMatchObject({ status: 400 });
  const second = document("second");
  second.brand = doc.brand;
  await expect(publish(prodWrite, second)).rejects.toMatchObject({
    status: 409,
  });
  expect(
    (await db.brand.findUniqueOrThrow({ where: { slug: doc.brand.slug } }))
      .isDemo,
  ).toBe(true);
});

it("shows a product created in production", async () => {
  const products = new ProductAdminService(
    db,
    config("production"),
    new MediaStorage(config("production")),
  );
  const call = async (
    command: Parameters<ProductAdminService["run"]>[2],
  ): Promise<string> =>
    (
      (await products.run(actor("admin"), randomUUID(), command)).data as {
        id: string;
      }
    ).id;
  const categoryId = await call({
    kind: "category",
    input: { name: `Category ${run}`, slug: `${run}-category` },
  });
  const slug = `${run}-product`;
  const id = await call({
    kind: "create",
    fields: {
      sku: `${run}-sku`,
      slug,
      name: "Test product",
      description: "Synthetic test product.",
      categoryId,
      pricePaise: "100000",
      taxClass: "TEST",
      active: true,
    },
  });
  const category = await db.productCategory.findUniqueOrThrow({
    where: { id: categoryId },
  });
  expect(category.isDemo).toBe(false);
  const response = await prod.get(`/products/${slug}`);
  expect(
    PublicProductDetailResponse.parse(await response.json()).data.isDemo,
  ).toBe(false);
  // Keep it out of other suites' production reads.
  await db.product.update({ where: { id }, data: { active: false } });
});
