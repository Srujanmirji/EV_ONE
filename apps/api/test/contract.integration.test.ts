import { createHash, randomUUID } from "node:crypto";
import {
  ServiceUnavailableException,
  type INestApplication,
} from "@nestjs/common";
import { CatalogueEditorService } from "../src/catalogue/catalogue-editor.service.js";
import { ListingService } from "../src/marketplace/listing.service.js";
import { AdminFinanceService } from "../src/finance/admin-finance.service.js";
import { FinanceService } from "../src/finance/finance.service.js";
import { AccountService } from "../src/account/account.service.js";
import { ListingReportService } from "../src/marketplace/listing-report.service.js";
import { AuditAdminService } from "../src/identity/audit-admin.service.js";
import { ChargingService } from "../src/charging/charging.service.js";
import { CartService } from "../src/marketplace/cart.service.js";
import { CheckoutService } from "../src/checkout/checkout.service.js";
import { OrdersAdminService } from "../src/checkout/orders-admin.service.js";
import { signWebhook } from "../src/checkout/provider.js";
import { WebhookService } from "../src/checkout/webhook.service.js";
import { DealerService } from "../src/marketplace/dealer.service.js";
import { EnquiryService } from "../src/marketplace/enquiry.service.js";
import { ListingModerationService } from "../src/marketplace/listing-moderation.service.js";
import { ProductAdminService } from "../src/marketplace/product-admin.service.js";
import { VerificationAdminService } from "../src/marketplace/verification-admin.service.js";
import { partnerPublicKey, signedReport } from "./verification-fixture.js";
import { catalogueDocument } from "./fixtures/catalogue-document.js";
import { articleDocument } from "./fixtures/article-document.js";
import { DeletionAdminService } from "../src/account/deletion-admin.service.js";
import { ArticleEditorService } from "../src/editorial/article-editor.service.js";
import { ErrorEnvelope, SellerListingResponse, routes } from "@evone/contracts";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import sharp from "sharp";
import { mediaFixture } from "./media-fixture.js";
import type { ApiConfig } from "../src/config/env.js";
import { loadConfig } from "../src/config/env.js";
import {
  seedSessions,
  sessionEnv,
  sessionHeaders,
  sessionIssuer,
} from "./session-fixture.js";
import { API_PREFIX, createApp } from "../src/create-app.js";
import type { ReadinessCheck } from "../src/health/readiness.js";
import {
  cleanup,
  databaseUrl,
  db,
  run,
  model,
  publishedBrand,
  variant,
} from "./support.js";

// Contract tests: what the API serves must match @evone/contracts exactly.
// Fails on a served-but-undocumented route, a documented-but-missing route,
// a documented status with no request below, or a body that does not parse.

let app: INestApplication;
let config: ApiConfig;
let storage: Awaited<ReturnType<typeof mediaFixture>>;
let base: string;
let dependencyUp = true;
const dependency: ReadinessCheck = {
  name: "database",
  check: () =>
    dependencyUp ? Promise.resolve() : Promise.reject(new Error("down")),
};

const webhookSecret = "synthetic-contract-webhook-".padEnd(40, "x");

/** One concrete request per documented (operationId, status). */
type ContractRequest =
  string | { path: string; body?: unknown; headers?: Record<string, string> };
let requests: Record<string, Record<string, ContractRequest>> = {};
const pathOf = (request: ContractRequest) =>
  typeof request === "string" ? request : request.path;
let archiveTarget: { id: string; sellerId: string };
let syntheticWebp: Buffer;
let limited = false;
let inviteCapHash: string;
let financePartnerId: string;
let refunding: {
  path: string;
  body: unknown;
  headers: Record<string, string>;
};

beforeAll(async () => {
  storage = await mediaFixture();
  config = loadConfig({
    ...storage.env,
    LOCAL_LISTING_PREVIEWS: "true",
    FINANCE_LEADS_ENABLED: "true",
    ...sessionEnv,
    CHARGING_ENABLED: "true",
    DATABASE_URL: databaseUrl,
    REDIS_URL: "redis://127.0.0.1:6379",
    CHECKOUT_ENABLED: "true",
    // The public finance routes are limited by address only.
    API_TRUSTED_PROXY_HOPS: "1",
    PAYMENT_PROVIDER: "fake",
    PAYMENT_WEBHOOK_SECRET: webhookSecret,
  });
  app = await createApp({
    config,
    db,
    readinessChecks: [dependency],
    rateLimit: {
      store: {
        hit: () => Promise.resolve({ count: limited ? 1e9 : 1, ttlMs: 1000 }),
      },
    },
  });
  await app.listen(0, "127.0.0.1");
  base = `${await app.getUrl()}/${API_PREFIX}`;

  const authorizationUser = await db.user.create({
    data: {
      authIssuer: sessionIssuer,
      authProviderId: `contract_${run}`,
      status: "ACTIVE",
    },
  });
  await db.roleAssignment.create({
    data: { userId: authorizationUser.id, role: "USER", scopeType: "GLOBAL" },
  });
  await seedSessions(
    db,
    authorizationUser.authProviderId,
    `no_grant_${run}`,
    `contract_probe_${run}`,
  );
  const authorizationHeader = sessionHeaders(authorizationUser.authProviderId);
  const image = await sharp({
    create: { width: 2, height: 2, channels: 3, background: "red" },
  })
    .png()
    .toBuffer();
  syntheticWebp = await sharp(image).webp().toBuffer();
  const pending = await db.mediaAsset.create({
    data: {
      ownerId: authorizationUser.id,
      contentType: "image/png",
      sizeBytes: image.length,
      expiresAt: new Date(Date.now() + 300000),
    },
  });
  const ready = await db.mediaAsset.create({
    data: {
      ownerId: authorizationUser.id,
      contentType: "image/png",
      sizeBytes: image.length,
      expiresAt: new Date(Date.now() + 300000),
      status: "READY",
      objectKey: "ready/synthetic-contract.webp",
    },
  });
  storage.objects.set(
    `/local-media/quarantine/${authorizationUser.id}/${pending.id}`,
    { body: image, type: "image/png" },
  );
  const noGrantHeader = sessionHeaders(`no_grant_${run}`);
  const editor = await db.user.create({
    data: {
      authIssuer: sessionIssuer,
      authProviderId: `contract_editor_${run}`,
      status: "ACTIVE",
      roles: { create: { role: "EDITOR", scopeType: "GLOBAL" } },
    },
  });
  const admin = await db.user.create({
    data: {
      authIssuer: sessionIssuer,
      authProviderId: `contract_admin_${run}`,
      status: "ACTIVE",
      roles: { create: { role: "ADMIN", scopeType: "GLOBAL" } },
    },
  });
  await seedSessions(db, editor.authProviderId, admin.authProviderId);
  const editorHeaders = sessionHeaders(editor.authProviderId);
  const adminHeaders = sessionHeaders(admin.authProviderId);
  const document = catalogueDocument(`contract-${run}`);
  const getDraft = await db.catalogueDraft.create({
    data: { ownerId: editor.id, document },
  });
  const saveDraft = await db.catalogueDraft.create({
    data: { ownerId: editor.id, document },
  });
  const submitDraft = await db.catalogueDraft.create({
    data: { ownerId: editor.id, document },
  });
  const reviewDraft = await db.catalogueDraft.create({
    data: { ownerId: editor.id, document, status: "IN_REVIEW" },
  });
  const editorRequests: Record<string, Record<string, ContractRequest>> = {};
  for (const [operationId, path, body, headers] of [
    [
      "listCatalogueDrafts",
      "/admin/catalogue/drafts",
      undefined,
      editorHeaders,
    ],
    [
      "createCatalogueDraft",
      "/admin/catalogue/drafts",
      { document },
      editorHeaders,
    ],
    [
      "getCatalogueDraft",
      `/admin/catalogue/drafts/${getDraft.id}`,
      undefined,
      editorHeaders,
    ],
    [
      "saveCatalogueDraft",
      `/admin/catalogue/drafts/${saveDraft.id}`,
      { version: 1, document },
      editorHeaders,
    ],
    [
      "submitCatalogueDraft",
      `/admin/catalogue/drafts/${submitDraft.id}/submit`,
      { version: 1 },
      editorHeaders,
    ],
    [
      "reviewCatalogueDraft",
      `/admin/catalogue/drafts/${reviewDraft.id}/review`,
      { version: 1, decision: "APPROVE", reviewedSources: true },
      adminHeaders,
    ],
  ] as const) {
    const request = { path, ...(body ? { body } : {}), headers };
    const invalid = body
      ? { ...request, body: {} }
      : {
          ...request,
          path: path.includes(getDraft.id)
            ? path.replace(getDraft.id, "bad-id")
            : path + "?cursor=bad-id",
        };
    const cases: Record<string, ContractRequest> = {
      200: request,
      400: invalid,
      401: { path, ...(body ? { body } : {}) },
      403: { ...request, headers: authorizationHeader },
      503: request,
    };
    if (path.includes("/drafts/"))
      cases[404] = {
        ...request,
        path: path.replace(
          /drafts\/[^/]+/,
          "drafts/7f088e6e-32fd-4086-af08-0aef72dabef2",
        ),
      };
    if (body && "version" in body)
      cases[409] = { ...request, body: { ...body, version: 999 } };
    editorRequests[operationId] = cases;
  }
  const brand = await publishedBrand();
  const m = await model(brand.id);
  const v = await variant(m.id);
  const v2 = await variant(m.id);
  const proposal = (body: unknown) => ({
    path: "/admin/catalogue/drafts",
    body,
    headers: adminHeaders,
  });
  const note = "DEMO contract change request";
  Object.assign(editorRequests.createCatalogueDraft!, {
    404: proposal({ change: "CORRECTION", modelId: randomUUID(), note }),
    409: proposal({
      change: "ARCHIVE_VARIANT",
      modelId: m.id,
      variantSlug: "unknown",
      note,
    }),
  });

  // Seller listing drafts. Listings and their variant references are
  // immutable evidence (ON DELETE RESTRICT), so the demo catalogue rows below
  // deliberately avoid the `${run}-` slugs that cleanup() deletes.
  const seller = async (path: string, method: string, body?: unknown) => {
    const res = await fetch(`${base}${path}`, {
      method,
      headers: { ...authorizationHeader, "Content-Type": "application/json" },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    expect(res.status, `${method} ${path}`).toBe(200);
    return SellerListingResponse.parse(await res.json()).data;
  };
  const draft = () => seller("/listings", "POST", {});
  const readyPhoto = async () => {
    const id = randomUUID();
    const key = `ready/${id}/${randomUUID()}.webp`;
    storage.objects.set(`/local-media/${key}`, {
      body: syntheticWebp,
      type: "image/webp",
    });
    const asset = await db.mediaAsset.create({
      data: {
        id,
        ownerId: authorizationUser.id,
        contentType: "image/webp",
        sizeBytes: syntheticWebp.length,
        status: "READY",
        objectKey: key,
        expiresAt: new Date(Date.now() + 300000),
      },
    });
    return { mediaAssetId: asset.id, alt: "DEMO synthetic contract photo" };
  };
  const listingBrand = await db.brand.create({
    data: {
      name: "ZZZ DEMO Contract Listing Brand",
      slug: `demo-contract-${randomUUID()}`,
      isDemo: true,
      status: "PUBLISHED",
    },
  });
  const listingModel = await db.evModel.create({
    data: {
      brandId: listingBrand.id,
      name: "ZZZ DEMO Contract Listing Model",
      slug: "demo-model",
      vehicleType: "SCOOTER",
      isDemo: true,
      status: "PUBLISHED",
    },
  });
  const listingVariant = await db.evVariant.create({
    data: {
      modelId: listingModel.id,
      name: "DEMO Contract Listing Variant",
      slug: "demo-variant",
      isDemo: true,
      status: "PUBLISHED",
    },
  });
  const getRow = await draft();
  const saveRow = await draft();
  const attachRow = await draft();
  let submitRow = await draft();
  submitRow = await seller(`/listings/${submitRow.id}`, "PATCH", {
    version: submitRow.version,
    fields: {
      ...submitRow.fields,
      preferredVehicleType: "SCOOTER",
      variantId: listingVariant.id,
      year: 2024,
      odometerKm: 123,
      ownershipCount: 1,
      city: "DEMO City",
      askingPricePaise: "25000000",
      conditionNotes: "DEMO synthetic condition; no personal information.",
    },
  });
  const withPhoto = async (row: { id: string; version: number }) =>
    seller(`/listings/${row.id}/media`, "POST", {
      version: row.version,
      ...(await readyPhoto()),
    });
  submitRow = await withPhoto(submitRow);
  let publishedRow = await draft();
  publishedRow = await seller(`/listings/${publishedRow.id}`, "PATCH", {
    version: publishedRow.version,
    fields: {
      ...publishedRow.fields,
      preferredVehicleType: "SCOOTER",
      variantId: listingVariant.id,
      year: 2024,
      odometerKm: 123,
      ownershipCount: 1,
      city: "DEMO City",
      askingPricePaise: "25000000",
      conditionNotes: "DEMO synthetic condition; no personal information.",
    },
  });
  publishedRow = await withPhoto(publishedRow);
  publishedRow = await seller(`/listings/${publishedRow.id}/submit`, "POST", {
    version: publishedRow.version,
    sellerDeclaration: true,
  });
  await db.$transaction(async (tx) => {
    const requestId = randomUUID();
    await tx.$queryRaw`SELECT set_config('evone.actor_id', ${admin.id}, true), set_config('evone.request_id', ${requestId}, true)`;
    await tx.listingReview.create({
      data: {
        listingId: publishedRow.id,
        listingVersion: publishedRow.version,
        reviewerId: admin.id,
        decision: "APPROVE",
        snapshot: {},
        requestId,
      },
    });
  });
  archiveTarget = { id: publishedRow.id, sellerId: authorizationUser.id };
  let archivable = await draft();
  archivable = await seller(`/listings/${archivable.id}`, "PATCH", {
    version: archivable.version,
    fields: publishedRow.fields,
  });
  archivable = await withPhoto(archivable);
  archivable = await seller(`/listings/${archivable.id}/submit`, "POST", {
    version: archivable.version,
    sellerDeclaration: true,
  });
  await db.$transaction(async (tx) => {
    const requestId = randomUUID();
    await tx.$queryRaw`SELECT set_config('evone.actor_id', ${admin.id}, true), set_config('evone.request_id', ${requestId}, true)`;
    await tx.listingReview.create({
      data: {
        listingId: archivable.id,
        listingVersion: archivable.version,
        reviewerId: admin.id,
        decision: "APPROVE",
        snapshot: {},
        requestId,
      },
    });
  });
  archivable = { ...archivable, version: archivable.version + 1 };
  const editRow = await withPhoto(await draft());
  const removeRow = await withPhoto(await draft());
  const listingCases: [string, string, Record<string, unknown>?][] = [
    ["listOwnListings", "/seller/listings"],
    ["createListingDraft", "/listings", {}],
    ["getOwnListing", `/listings/${getRow.id}`],
    [
      "saveListingDraft",
      `/listings/${saveRow.id}`,
      { version: saveRow.version, fields: saveRow.fields },
    ],
    [
      "submitListingDraft",
      `/listings/${submitRow.id}/submit`,
      { version: submitRow.version, sellerDeclaration: true },
    ],
    [
      "changeListingStatus",
      `/listings/${archivable.id}/status`,
      { version: archivable.version, action: "EDIT" },
    ],
    [
      "attachListingPhoto",
      `/listings/${attachRow.id}/media`,
      { version: attachRow.version, ...(await readyPhoto()) },
    ],
    [
      "editListingPhoto",
      `/listings/${editRow.id}/media/${editRow.media[0]!.id}`,
      { version: editRow.version, alt: "DEMO updated contract photo" },
    ],
    [
      "removeListingPhoto",
      `/listings/${removeRow.id}/media/${removeRow.media[0]!.id}`,
      { version: removeRow.version },
    ],
  ];
  const listingRequests: Record<string, Record<string, ContractRequest>> = {};
  for (const [operationId, path, body] of listingCases) {
    const request = {
      path,
      ...(body ? { body } : {}),
      headers: authorizationHeader,
    };
    const cases: Record<string, ContractRequest> = {
      200: request,
      // Strict schemas reject unknown keys; GETs get a malformed UUID instead.
      400: body
        ? { ...request, body: { ...body, unexpected: true } }
        : {
            ...request,
            path: path.startsWith("/listings/")
              ? "/listings/not-a-uuid"
              : `${path}?cursor=bad-id`,
          },
      401: { path, ...(body ? { body } : {}) },
      403: { ...request, headers: noGrantHeader },
      503: request,
    };
    if (path.startsWith("/listings/")) {
      cases[404] = {
        ...request,
        path: path.replace(
          /^\/listings\/[^/]+/,
          "/listings/7f088e6e-32fd-4086-af08-0aef72dabef2",
        ),
      };
      if (body) cases[409] = { ...request, body: { ...body, version: 999 } };
    }
    listingRequests[operationId] = cases;
  }

  const pendingListing = async () => {
    let row = await draft();
    row = await seller(`/listings/${row.id}`, "PATCH", {
      version: row.version,
      fields: submitRow.fields,
    });
    row = await withPhoto(row);
    return seller(`/listings/${row.id}/submit`, "POST", {
      version: row.version,
      sellerDeclaration: true,
    });
  };
  const reviewRow = await pendingListing();
  const approveRow = await pendingListing();
  const rejectRow = await pendingListing();
  const takeDownRow = await pendingListing();
  await db.$transaction(async (tx) => {
    const requestId = randomUUID();
    await tx.$queryRaw`SELECT set_config('evone.actor_id', ${admin.id}, true), set_config('evone.request_id', ${requestId}, true)`;
    await tx.listingReview.create({
      data: {
        listingId: takeDownRow.id,
        listingVersion: takeDownRow.version,
        reviewerId: admin.id,
        decision: "APPROVE",
        snapshot: {},
        requestId,
      },
    });
  });
  const moderationCases: [string, string, Record<string, unknown>?][] = [
    ["listListingReviewQueue", "/admin/listings"],
    ["getListingForReview", `/admin/listings/${reviewRow.id}`],
    [
      "approveListing",
      `/admin/listings/${approveRow.id}/approve`,
      { version: approveRow.version },
    ],
    [
      "rejectListing",
      `/admin/listings/${rejectRow.id}/reject`,
      { version: rejectRow.version, reason: "DEMO contract rejection." },
    ],
    [
      "takeDownListing",
      `/admin/listings/${takeDownRow.id}/take-down`,
      // Approval moved it on one version.
      { version: takeDownRow.version + 1, reason: "DEMO contract take-down." },
    ],
  ];
  const moderationRequests: Record<
    string,
    Record<string, ContractRequest>
  > = {};
  for (const [operationId, path, body] of moderationCases) {
    const request = {
      path,
      ...(body ? { body } : {}),
      headers: adminHeaders,
    };
    const list = path === "/admin/listings";
    const cases: Record<string, ContractRequest> = {
      200: request,
      400: body
        ? { ...request, body: { ...body, unexpected: true } }
        : {
            ...request,
            path: list ? `${path}?cursor=bad-id` : "/admin/listings/not-a-uuid",
          },
      401: { path, ...(body ? { body } : {}) },
      403: { ...request, headers: authorizationHeader },
      503: request,
    };
    if (!list)
      cases[404] = {
        ...request,
        path: path.replace(
          /listings\/[^/]+/,
          "listings/7f088e6e-32fd-4086-af08-0aef72dabef2",
        ),
      };
    if (body) cases[409] = { ...request, body: { ...body, version: 999 } };
    moderationRequests[operationId] = cases;
  }

  const contractCategory = await db.productCategory.create({
    data: { name: "DEMO contract", slug: `demo-contract-${run}`, isDemo: true },
  });
  const productFields = (suffix: string) => ({
    sku: `DEMO-contract-${run}-${suffix}`,
    slug: `demo-contract-${run}-${suffix}`,
    name: "DEMO contract product",
    description: "DEMO synthetic product.",
    categoryId: contractCategory.id,
    pricePaise: "100",
    taxClass: "DEMO",
    active: false,
  });
  const existingFields = productFields("existing");
  const contractProduct = await db.product.create({
    data: {
      ...existingFields,
      pricePaise: 100n,
      isDemo: true,
      inventory: { create: {} },
    },
  });
  const contractProductSlug = `demo-contract-public-${run}`;
  const productAssetId = randomUUID();
  const productObjectKey = `ready/${productAssetId}/${randomUUID()}.webp`;
  storage.objects.set(`/local-media/${productObjectKey}`, {
    body: syntheticWebp,
    type: "image/webp",
  });
  await db.mediaAsset.create({
    data: {
      id: productAssetId,
      ownerId: authorizationUser.id,
      contentType: "image/webp",
      sizeBytes: syntheticWebp.length,
      status: "READY",
      objectKey: productObjectKey,
      expiresAt: new Date(Date.now() + 300000),
    },
  });
  const productPhotoId = randomUUID();
  const { id: contractProductId } = await db.product.create({
    data: {
      ...productFields("public"),
      slug: contractProductSlug,
      media: {
        create: {
          id: productPhotoId,
          objectKey: productObjectKey,
          alt: "DEMO synthetic accessory",
          position: 0,
        },
      },
      pricePaise: 100n,
      active: true,
      isDemo: true,
      inventory: { create: { onHand: 5 } },
    },
  });
  const productRoute = (
    path: string,
    body?: Record<string, unknown>,
    extra: Record<string, ContractRequest> = {},
  ): Record<string, ContractRequest> => {
    const request = {
      path,
      ...(body ? { body } : {}),
      headers: adminHeaders,
    };
    return {
      200: request,
      400: body
        ? { ...request, body: { ...body, unexpected: true } }
        : { ...request, path: `${path.split("?")[0]}?unexpected=1` },
      401: { path, ...(body ? { body } : {}) },
      403: { ...request, headers: authorizationHeader },
      503: request,
      ...extra,
    };
  };
  const productPath = `/admin/products/${contractProduct.id}`;
  const missingProduct = "/admin/products/7f088e6e-32fd-4086-af08-0aef72dabef2";
  const stock = { action: "STOCK", version: 1, onHand: 5 };
  const productRequests = {
    listAdminProducts: productRoute("/admin/products"),
    createAdminProduct: productRoute(
      "/admin/products",
      { fields: productFields("new") },
      {
        409: {
          path: "/admin/products",
          body: { fields: existingFields },
          headers: adminHeaders,
        },
      },
    ),
    getAdminProduct: productRoute(productPath, undefined, {
      400: { path: "/admin/products/not-a-uuid", headers: adminHeaders },
      404: { path: missingProduct, headers: adminHeaders },
    }),
    changeAdminProduct: productRoute(productPath, stock, {
      404: { path: missingProduct, body: stock, headers: adminHeaders },
      409: {
        path: productPath,
        body: { ...stock, version: 999 },
        headers: adminHeaders,
      },
    }),
    searchProductVariants: productRoute("/admin/product-variants?q=DEMO"),
    createProductCategory: productRoute(
      "/admin/product-categories",
      { name: "DEMO new", slug: `demo-contract-new-${run}` },
      {
        409: {
          path: "/admin/product-categories",
          body: { name: "DEMO dup", slug: contractCategory.slug },
          headers: adminHeaders,
        },
      },
    ),
  };

  const enquiry = {
    path: `/listings/${publishedRow.id}/enquiries`,
    body: {
      message: "DEMO contract enquiry message.",
      consent: true,
    },
    headers: adminHeaders,
  };
  const enquiryRequests: Record<string, Record<string, ContractRequest>> = {
    createEnquiry: {
      200: enquiry,
      400: { ...enquiry, body: { ...enquiry.body, consent: false } },
      401: { path: enquiry.path, body: enquiry.body },
      403: { ...enquiry, headers: noGrantHeader },
      404: {
        ...enquiry,
        path: "/listings/7f088e6e-32fd-4086-af08-0aef72dabef2/enquiries",
      },
      409: { ...enquiry, headers: authorizationHeader },
      429: enquiry,
      503: enquiry,
    },
    listMyEnquiries: {
      200: { path: "/me/enquiries", headers: adminHeaders },
      401: "/me/enquiries",
      403: { path: "/me/enquiries", headers: noGrantHeader },
      503: { path: "/me/enquiries", headers: adminHeaders },
    },
  };

  const {
    seller: { publicId: sellerPublicId },
  } = await db.listing.findUniqueOrThrow({
    where: { id: publishedRow.id },
    select: { seller: { select: { publicId: true } } },
  });
  const dealerOrg = await db.dealerOrg.create({
    data: {
      displayName: "DEMO Contract Motors",
      city: "DEMO City",
      status: "APPROVED",
      verifiedScope: "DEMO trading name",
      verifiedAt: new Date("2026-01-10"),
      verifiedUntil: new Date(Date.now() + 86_400_000),
    },
  });
  const owned = await db.enquiry.create({
    data: {
      listingId: publishedRow.id,
      buyerUserId: admin.id,
      sellerUserId: authorizationUser.id,
      message: "DEMO contract lead message.",
      contactPhone: "9000000000",
      consentVersion: "v1",
      consentedAt: new Date(),
      status: "CLOSED",
    },
  });
  const act = {
    path: `/seller/enquiries/${owned.id}/status`,
    body: { action: "SPAM" },
    headers: authorizationHeader,
  };
  const save = {
    path: "/me/favourites",
    body: { listingId: publishedRow.id },
    headers: adminHeaders,
  };
  const unsave = `/me/favourites/${publishedRow.id}`;
  const leadRequests: Record<string, Record<string, ContractRequest>> = {
    listSellerEnquiries: {
      200: { path: "/seller/enquiries", headers: authorizationHeader },
      401: "/seller/enquiries",
      403: { path: "/seller/enquiries", headers: noGrantHeader },
      503: { path: "/seller/enquiries", headers: authorizationHeader },
    },
    updateSellerEnquiry: {
      200: act,
      400: { ...act, body: { action: "NOPE" } },
      401: { path: act.path, body: act.body },
      403: { ...act, headers: noGrantHeader },
      404: {
        ...act,
        path: "/seller/enquiries/7f088e6e-32fd-4086-af08-0aef72dabef2/status",
      },
      409: { ...act, body: { action: "ACKNOWLEDGE" } },
      503: act,
    },
    listFavourites: {
      200: { path: "/me/favourites", headers: adminHeaders },
      401: "/me/favourites",
      403: { path: "/me/favourites", headers: noGrantHeader },
      503: { path: "/me/favourites", headers: adminHeaders },
    },
    addFavourite: {
      200: save,
      400: { ...save, body: { listingId: "not-a-uuid" } },
      401: { path: save.path, body: save.body },
      403: { ...save, headers: noGrantHeader },
      404: {
        ...save,
        body: { listingId: "7f088e6e-32fd-4086-af08-0aef72dabef2" },
      },
      503: save,
    },
    removeFavourite: {
      200: { path: unsave, headers: adminHeaders },
      400: { path: "/me/favourites/not-a-uuid", headers: adminHeaders },
      401: unsave,
      403: { path: unsave, headers: noGrantHeader },
      503: { path: unsave, headers: adminHeaders },
    },
  };
  const contractDealer = (status: "APPROVED" | "PENDING" = "APPROVED") =>
    db.dealerOrg.create({
      data: {
        displayName: "DEMO Contract Dealer",
        city: "DEMO City",
        status,
        ...(status === "APPROVED"
          ? {
              verifiedScope: "DEMO trading name",
              verifiedAt: new Date("2026-01-10"),
              verifiedUntil: new Date(Date.now() + 86_400_000),
            }
          : {}),
      },
    });
  const { id: ownDealer } = await contractDealer();
  const { id: otherDealer } = await contractDealer();
  const { id: waitingDealer } = await contractDealer("PENDING");
  await db.dealerMember.create({
    data: { dealerId: ownDealer, userId: authorizationUser.id, role: "OWNER" },
  });
  const staff = await db.user.create({
    data: {
      authIssuer: sessionIssuer,
      authProviderId: `contract_staff_${run}`,
      status: "ACTIVE",
      dealerMemberships: { create: { dealerId: ownDealer } },
    },
  });
  const inviteCode = async (dealerId: string) => {
    const code = randomUUID();
    const { id } = await db.dealerInvite.create({
      data: {
        dealerId,
        role: "STAFF",
        codeHash: createHash("sha256").update(code).digest("hex"),
        createdById: authorizationUser.id,
        expiresAt: new Date(Date.now() + 86_400_000),
      },
    });
    return { id, code };
  };
  const firstCode = await inviteCode(otherDealer);
  const secondCode = await inviteCode(otherDealer);
  const revocable = await inviteCode(ownDealer);
  const cap = await inviteCode(ownDealer);
  inviteCapHash = createHash("sha256").update(cap.code).digest("hex");
  let dealerRow = await seller("/listings", "POST", { dealerId: ownDealer });
  dealerRow = await seller(`/listings/${dealerRow.id}`, "PATCH", {
    version: dealerRow.version,
    fields: publishedRow.fields,
  });
  dealerRow = await withPhoto(dealerRow);
  dealerRow = await seller(`/listings/${dealerRow.id}/submit`, "POST", {
    version: dealerRow.version,
    sellerDeclaration: true,
  });
  await db.$transaction(async (tx) => {
    const requestId = randomUUID();
    await tx.$queryRaw`SELECT set_config('evone.actor_id', ${admin.id}, true), set_config('evone.request_id', ${requestId}, true)`;
    await tx.listingReview.create({
      data: {
        listingId: dealerRow.id,
        listingVersion: dealerRow.version,
        reviewerId: admin.id,
        decision: "APPROVE",
        snapshot: {},
        requestId,
      },
    });
  });
  dealerRow = await seller(`/listings/${dealerRow.id}`, "GET");
  const dealerLead = await db.enquiry.create({
    data: {
      listingId: dealerRow.id,
      buyerUserId: admin.id,
      sellerUserId: authorizationUser.id,
      message: "DEMO contract dealer lead.",
      contactPhone: "9000000000",
      consentVersion: "v1",
      consentedAt: new Date(),
    },
  });
  const missing = "7f088e6e-32fd-4086-af08-0aef72dabef2";
  const dealerCases = (
    path: string,
    headers: Record<string, string>,
    body: object | undefined,
    extra: Record<string, ContractRequest> = {},
  ): Record<string, ContractRequest> => {
    const request = { path, headers, ...(body ? { body } : {}) };
    return {
      200: request,
      401: { path, ...(body ? { body } : {}) },
      403: { ...request, headers: noGrantHeader },
      503: request,
      ...extra,
    };
  };
  const own = `/dealer/${ownDealer}`;
  const inventoryAct = `${own}/inventory/${dealerRow.id}/status`;
  const leadAct = `${own}/enquiries/${dealerLead.id}/status`;
  const application = {
    legalName: "DEMO Contract Legal",
    displayName: "DEMO Contract Applicant",
    city: "DEMO City",
    contactPhone: "9000000000",
  };
  const approve = {
    action: "APPROVE",
    verifiedScope: "DEMO trading name",
    verifiedOn: "2026-01-10",
    expiresOn: "2099-01-01",
  };
  const bad = (
    path: string,
    headers: Record<string, string>,
    body?: object,
  ) => ({
    path,
    headers,
    ...(body ? { body } : {}),
  });
  const dealerRequests: Record<string, Record<string, ContractRequest>> = {
    listMyDealers: dealerCases("/dealer/me", authorizationHeader, undefined),
    applyAsDealer: dealerCases(
      "/dealer/applications",
      adminHeaders,
      application,
      {
        400: bad("/dealer/applications", adminHeaders, {}),
        409: bad("/dealer/applications", adminHeaders, application),
      },
    ),
    acceptDealerInvite: dealerCases(
      "/dealer/invites/accept",
      adminHeaders,
      { code: firstCode.code },
      {
        400: bad("/dealer/invites/accept", adminHeaders, { code: "x" }),
        404: bad("/dealer/invites/accept", adminHeaders, {
          code: randomUUID(),
        }),
        409: bad("/dealer/invites/accept", adminHeaders, {
          code: secondCode.code,
        }),
      },
    ),
    listDealerInventory: dealerCases(
      `${own}/inventory`,
      authorizationHeader,
      undefined,
      { 400: bad("/dealer/not-a-uuid/inventory", authorizationHeader) },
    ),
    updateDealerListing: dealerCases(
      inventoryAct,
      authorizationHeader,
      { version: dealerRow.version, action: "ARCHIVE" },
      {
        400: bad(inventoryAct, authorizationHeader, {}),
        404: bad(`${own}/inventory/${missing}/status`, authorizationHeader, {
          version: 1,
          action: "ARCHIVE",
        }),
        409: bad(inventoryAct, authorizationHeader, {
          version: 999,
          action: "ARCHIVE",
        }),
      },
    ),
    listDealerEnquiries: dealerCases(
      `${own}/enquiries`,
      authorizationHeader,
      undefined,
      { 400: bad("/dealer/not-a-uuid/enquiries", authorizationHeader) },
    ),
    updateDealerEnquiry: dealerCases(
      leadAct,
      authorizationHeader,
      { action: "ACKNOWLEDGE" },
      {
        400: bad(leadAct, authorizationHeader, {}),
        404: bad(`${own}/enquiries/${missing}/status`, authorizationHeader, {
          action: "CLOSE",
        }),
        409: bad(leadAct, authorizationHeader, { action: "ACKNOWLEDGE" }),
      },
    ),
    getDealerTeam: dealerCases(`${own}/team`, authorizationHeader, undefined, {
      400: bad("/dealer/not-a-uuid/team", authorizationHeader),
    }),
    createDealerInvite: dealerCases(
      `${own}/invites`,
      authorizationHeader,
      { role: "STAFF" },
      {
        400: bad(`${own}/invites`, authorizationHeader, {}),
        // Reached after the 200 case; filled to the open-invite cap below.
        409: bad(`${own}/invites`, authorizationHeader, { role: "STAFF" }),
      },
    ),
    revokeDealerInvite: dealerCases(
      `${own}/invites/${revocable.id}/revoke`,
      authorizationHeader,
      {},
      {
        400: bad(`${own}/invites/nope/revoke`, authorizationHeader, {}),
        404: bad(`${own}/invites/${missing}/revoke`, authorizationHeader, {}),
      },
    ),
    removeDealerMember: dealerCases(
      `${own}/members/${staff.publicId}/remove`,
      authorizationHeader,
      {},
      {
        400: bad(`${own}/members/nope/remove`, authorizationHeader, {}),
        404: bad(`${own}/members/${missing}/remove`, authorizationHeader, {}),
        409: bad(
          `${own}/members/${authorizationUser.publicId}/remove`,
          authorizationHeader,
          {},
        ),
      },
    ),
    listAdminDealers: dealerCases("/admin/dealers", adminHeaders, undefined, {
      400: bad("/admin/dealers?limit=51", adminHeaders),
    }),
    decideDealer: dealerCases(
      `/admin/dealers/${waitingDealer}/decision`,
      adminHeaders,
      approve,
      {
        400: bad(`/admin/dealers/${waitingDealer}/decision`, adminHeaders, {}),
        404: bad(`/admin/dealers/${missing}/decision`, adminHeaders, approve),
        409: bad(`/admin/dealers/${waitingDealer}/decision`, adminHeaders, {
          action: "REJECT",
          reason: "DEMO reason",
        }),
      },
    ),
  };
  const cartItem = `/cart/items/${contractProductId}`;
  const setItem = {
    path: cartItem,
    body: { quantity: 1 },
    headers: adminHeaders,
  };
  const cartRequests: Record<string, Record<string, ContractRequest>> = {
    getCart: {
      200: { path: "/cart", headers: adminHeaders },
      401: "/cart",
      403: { path: "/cart", headers: noGrantHeader },
      503: { path: "/cart", headers: adminHeaders },
    },
    setCartItem: {
      200: setItem,
      400: { ...setItem, body: { quantity: 0 } },
      401: { path: cartItem, body: setItem.body },
      403: { ...setItem, headers: noGrantHeader },
      404: {
        ...setItem,
        path: "/cart/items/7f088e6e-32fd-4086-af08-0aef72dabef2",
      },
      409: { ...setItem, body: { quantity: 10 } },
      503: setItem,
    },
    removeCartItem: {
      200: { path: cartItem, headers: adminHeaders },
      400: { path: "/cart/items/not-a-uuid", headers: adminHeaders },
      401: cartItem,
      403: { path: cartItem, headers: noGrantHeader },
      503: { path: cartItem, headers: adminHeaders },
    },
  };
  const seedArticle = async (
    name: string,
    state: "DRAFT" | "IN_REVIEW" | "PUBLISHED",
  ) => {
    const doc = articleDocument(`contract-${name}-${run}`);
    return db.article.create({
      data: {
        ownerId: editor.id,
        slug: doc.slug,
        document: doc,
        status: state,
        ...(state === "PUBLISHED"
          ? {
              reviewerId: admin.id,
              reviewedAt: new Date(),
              publishedAt: new Date(),
            }
          : {}),
      },
    });
  };
  const [articleDraft, articleSave, articleSubmit, articleReview, articleLive] =
    [
      await seedArticle("get", "DRAFT"),
      await seedArticle("save", "DRAFT"),
      await seedArticle("submit", "DRAFT"),
      await seedArticle("review", "IN_REVIEW"),
      await seedArticle("live", "PUBLISHED"),
    ];
  const articleUnpublish = await seedArticle("unpublish", "PUBLISHED");
  const articleCorrection = await seedArticle("correction", "PUBLISHED");
  await db.article.update({
    where: { id: articleCorrection.id },
    data: {
      correction: articleDocument(`contract-correction-${run}`),
      correctionStatus: "DRAFT",
    },
  });
  const missingArticle = "/admin/articles/7f088e6e-32fd-4086-af08-0aef72dabef2";
  const articleRoute = (
    path: string,
    body?: Record<string, unknown>,
    extra: Record<string, ContractRequest> = {},
    headers = editorHeaders,
  ): Record<string, ContractRequest> => {
    const request = { path, ...(body ? { body } : {}), headers };
    return {
      200: request,
      400: body
        ? { ...request, body: { ...body, unexpected: true } }
        : { ...request, path: `${path}?unexpected=1` },
      401: { path, ...(body ? { body } : {}) },
      403: { ...request, headers: authorizationHeader },
      503: request,
      ...extra,
    };
  };
  const onArticle = (
    id: string,
    suffix: string,
    body: Record<string, unknown>,
    headers = editorHeaders,
  ) =>
    articleRoute(
      `/admin/articles/${id}${suffix}`,
      body,
      {
        404: { path: `${missingArticle}${suffix}`, body, headers },
        409: {
          path: `/admin/articles/${id}${suffix}`,
          body: { ...body, version: 999 },
          headers,
        },
      },
      headers,
    );
  const articleRequests: Record<string, Record<string, ContractRequest>> = {
    listAdminArticles: articleRoute("/admin/articles"),
    createArticle: articleRoute(
      "/admin/articles",
      { document: articleDocument(`contract-new-${run}`) },
      {
        409: {
          path: "/admin/articles",
          body: { document: articleDocument(`contract-get-${run}`) },
          headers: editorHeaders,
        },
      },
    ),
    getAdminArticle: articleRoute(
      `/admin/articles/${articleDraft.id}`,
      undefined,
      {
        400: { path: "/admin/articles/not-a-uuid", headers: editorHeaders },
        404: { path: missingArticle, headers: editorHeaders },
      },
    ),
    saveArticle: onArticle(articleSave.id, "", {
      version: 1,
      document: articleDocument(`contract-save-${run}`),
    }),
    submitArticle: onArticle(articleSubmit.id, "/submit", { version: 1 }),
    reviewArticle: onArticle(
      articleReview.id,
      "/review",
      { version: 1, decision: "APPROVE", reviewedSources: true },
      adminHeaders,
    ),
    unpublishArticle: onArticle(articleUnpublish.id, "/unpublish", {
      version: 1,
      reason: "DEMO contract unpublish.",
    }),
    discardArticleCorrection: onArticle(
      articleCorrection.id,
      "/discard-correction",
      { version: 1 },
    ),
    listArticles: { 200: "/articles", 400: "/articles?category=NOPE" },
    getArticle: {
      200: `/articles/${articleLive.slug}`,
      400: "/articles/Not%20A%20Slug",
      404: "/articles/demo-does-not-exist",
    },
  };
  // Badge evidence. The admin never submits and approves the same record.
  const { id: checkerId } = await db.user.create({
    data: {
      authIssuer: sessionIssuer,
      authProviderId: `contract_checker_${run}`,
      status: "ACTIVE",
      roles: { create: { role: "ADMIN", scopeType: "GLOBAL" } },
    },
  });
  const actingAs = <T>(
    userId: string,
    work: (
      tx: Parameters<Parameters<typeof db.$transaction>[0]>[0],
    ) => Promise<T>,
  ) =>
    db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT set_config('evone.actor_id',${userId},true),set_config('evone.request_id',${randomUUID()},true)`;
      return work(tx);
    });
  const newPartner = (creator: string) =>
    actingAs(creator, (tx) =>
      tx.inspectionPartner.create({
        data: { name: "DEMO contract labs", publicKey: partnerPublicKey },
      }),
    );
  const activePartner = await newPartner(admin.id);
  await actingAs(checkerId, (tx) =>
    tx.inspectionPartner.update({
      where: { id: activePartner.id },
      data: { status: "ACTIVE" },
    }),
  );
  const theirPartner = await newPartner(checkerId);
  const ownPartner = await newPartner(admin.id);
  const inspected = await db.listing.findUniqueOrThrow({
    where: { id: publishedRow.id },
  });
  const pendingRecord = async (creator: string) => {
    const report = signedReport(inspected, activePartner.id);
    const signed = JSON.parse(report.reportPayload) as {
      method: string;
      inspectedOn: string;
      expiresAt: string;
    };
    return actingAs(creator, (tx) =>
      tx.listingVerification.create({
        data: {
          ...report,
          listingId: inspected.id,
          variantId: inspected.variantId!,
          year: inspected.year!,
          type: "BATTERY_INSPECTED",
          issuer: "DEMO contract labs",
          method: signed.method,
          inspectedOn: new Date(signed.inspectedOn),
          expiresAt: new Date(signed.expiresAt),
          partnerId: activePartner.id,
        },
      }),
    );
  };
  const toApprove = await pendingRecord(checkerId);
  const toRevoke = await pendingRecord(checkerId);
  const ownRecord = await pendingRecord(admin.id);
  const revoked = await pendingRecord(checkerId);
  await actingAs(checkerId, (tx) =>
    tx.listingVerification.update({
      where: { id: revoked.id },
      data: { status: "REVOKED" },
    }),
  );
  const missingId = "7f088e6e-32fd-4086-af08-0aef72dabef2";
  const asAdmin = (path: string, body?: unknown) => ({
    path,
    ...(body === undefined ? {} : { body }),
    headers: adminHeaders,
  });
  const verificationRoute = (
    path: string,
    body: unknown,
    extra: Record<string, ContractRequest>,
  ): Record<string, ContractRequest> => ({
    200: asAdmin(path, body),
    401: { path, ...(body === undefined ? {} : { body }) },
    403: { ...asAdmin(path, body), headers: authorizationHeader },
    503: asAdmin(path, body),
    ...extra,
  });
  const report = signedReport(inspected, activePartner.id);
  const transition = (action: string, id: string, conflictId: string) =>
    verificationRoute(
      `/admin/verifications/${id}/${action}`,
      {},
      {
        400: asAdmin(`/admin/verifications/bad-id/${action}`, {}),
        404: asAdmin(`/admin/verifications/${missingId}/${action}`, {}),
        409: asAdmin(`/admin/verifications/${conflictId}/${action}`, {}),
      },
    );
  const partner = { name: "DEMO registered", publicKey: partnerPublicKey };
  const activate = { status: "ACTIVE" };
  const verificationRequests = {
    listVerifications: verificationRoute("/admin/verifications", undefined, {
      400: asAdmin("/admin/verifications?status=NOPE"),
    }),
    submitVerification: verificationRoute("/admin/verifications", report, {
      400: asAdmin("/admin/verifications", { ...report, extra: true }),
      404: asAdmin(
        "/admin/verifications",
        signedReport({ ...inspected, id: missingId }, activePartner.id),
      ),
      409: asAdmin("/admin/verifications", {
        ...report,
        reportSignature: "AAAA",
      }),
    }),
    approveVerification: transition("approve", toApprove.id, ownRecord.id),
    revokeVerification: transition("revoke", toRevoke.id, revoked.id),
    getVerificationListing: verificationRoute(
      `/admin/verification-listings/${inspected.slug}`,
      undefined,
      {
        400: asAdmin("/admin/verification-listings/NOT_A_SLUG"),
        404: asAdmin("/admin/verification-listings/demo-does-not-exist"),
      },
    ),
    listInspectionPartners: verificationRoute(
      "/admin/inspection-partners",
      undefined,
      {},
    ),
    registerInspectionPartner: verificationRoute(
      "/admin/inspection-partners",
      partner,
      {
        400: asAdmin("/admin/inspection-partners", {
          ...partner,
          publicKey: "DEMO",
        }),
      },
    ),
    setInspectionPartnerStatus: verificationRoute(
      `/admin/inspection-partners/${theirPartner.id}/status`,
      activate,
      {
        400: asAdmin(`/admin/inspection-partners/bad-id/status`, activate),
        404: asAdmin(
          `/admin/inspection-partners/${missingId}/status`,
          activate,
        ),
        409: asAdmin(
          `/admin/inspection-partners/${ownPartner.id}/status`,
          activate,
        ),
      },
    ),
  };
  const withdraw = {
    path: `/me/consents/${owned.id}/withdraw`,
    headers: adminHeaders,
  };
  const mine = (path: string): Record<string, ContractRequest> => ({
    200: { path, headers: adminHeaders },
    401: path,
    // The probe session has no EVONE user row.
    403: { path, headers: noGrantHeader },
    503: { path, headers: adminHeaders },
  });
  const accountRequests: Record<string, Record<string, ContractRequest>> = {
    getMyProfile: mine("/me/profile"),
    updateMyProfile: {
      200: {
        path: "/me/profile",
        headers: adminHeaders,
        body: { displayName: "DEMO Probe" },
      },
      400: {
        path: "/me/profile",
        headers: adminHeaders,
        body: { displayName: 5 },
      },
      401: "/me/profile",
      // The body is checked before the account is looked up.
      403: {
        path: "/me/profile",
        headers: noGrantHeader,
        body: { displayName: "DEMO Probe" },
      },
      503: {
        path: "/me/profile",
        headers: adminHeaders,
        body: { displayName: "DEMO Probe" },
      },
    },
    listMyConsents: mine("/me/consents"),
    withdrawMyConsent: {
      200: withdraw,
      400: { path: "/me/consents/not-a-uuid/withdraw", headers: adminHeaders },
      401: withdraw.path,
      403: { ...withdraw, headers: noGrantHeader },
      404: {
        ...withdraw,
        path: "/me/consents/7f088e6e-32fd-4086-af08-0aef72dabef2/withdraw",
      },
      503: withdraw,
    },
    exportMyData: mine("/me/export"),
    getMyDeletionRequest: mine("/me/delete-request"),
    createMyDeletionRequest: mine("/me/delete-request"),
    cancelMyDeletionRequest: mine("/me/delete-request"),
  };
  const erasure = await db.accountDeletionRequest.create({
    data: { userId: editor.id },
  });
  const queue = "/admin/deletion-requests";
  const decide = {
    path: `${queue}/${erasure.id}/status`,
    body: { status: "IN_PROGRESS" },
    headers: adminHeaders,
  };
  const deletionAdminRequests: Record<
    string,
    Record<string, ContractRequest>
  > = {
    listAdminDeletionRequests: {
      200: { path: queue, headers: adminHeaders },
      400: { path: `${queue}?view=nope`, headers: adminHeaders },
      401: queue,
      403: { path: queue, headers: editorHeaders },
      503: { path: queue, headers: adminHeaders },
    },
    decideAdminDeletionRequest: {
      200: decide,
      400: { ...decide, body: { status: "REJECTED" } },
      401: { path: decide.path, body: decide.body },
      403: { ...decide, headers: editorHeaders },
      404: {
        ...decide,
        path: `${queue}/7f088e6e-32fd-4086-af08-0aef72dabef2/status`,
      },
      // Already in progress after the 200 case.
      409: decide,
      503: decide,
    },
  };
  const station = "/charging/stations";
  const stationReport = {
    path: `${station}/demo-harbour/reports`,
    body: { category: "NOT_WORKING" },
    headers: adminHeaders,
  };
  const chargerQueue = "/admin/charger-reports";
  const toTriage = await db.chargerReport.create({
    data: {
      reporterId: editor.id,
      provider: "demo",
      stationId: "demo-market",
      category: "WRONG_DETAILS",
    },
  });
  const triage = {
    path: `${chargerQueue}/${toTriage.id}/status`,
    body: { status: "RESOLVED" },
    headers: adminHeaders,
  };
  const chargingRequests: Record<string, Record<string, ContractRequest>> = {
    listChargingStations: {
      200: station,
      400: `${station}?minKw=fast`,
      503: station,
    },
    getChargingStation: {
      200: `${station}/demo-harbour`,
      400: `${station}/NOT_A_STATION`,
      404: `${station}/demo-nowhere`,
      503: `${station}/demo-harbour`,
    },
    reportChargingStation: {
      200: stationReport,
      400: { ...stationReport, body: {} },
      401: { path: stationReport.path, body: stationReport.body },
      403: { ...stationReport, headers: noGrantHeader },
      404: { ...stationReport, path: `${station}/demo-nowhere/reports` },
      // Already open after the 200 case.
      409: stationReport,
      503: stationReport,
    },
    listAdminChargerReports: {
      200: { path: chargerQueue, headers: adminHeaders },
      400: { path: `${chargerQueue}?view=nope`, headers: adminHeaders },
      401: chargerQueue,
      403: { path: chargerQueue, headers: editorHeaders },
      503: { path: chargerQueue, headers: adminHeaders },
    },
    decideAdminChargerReport: {
      200: triage,
      400: { ...triage, body: { status: "OPEN" } },
      401: { path: triage.path, body: triage.body },
      403: { ...triage, headers: editorHeaders },
      404: {
        ...triage,
        path: `${chargerQueue}/7f088e6e-32fd-4086-af08-0aef72dabef2/status`,
      },
      409: triage,
      503: triage,
    },
  };
  const newReport = {
    path: `/listings/${publishedRow.id}/reports`,
    body: { category: "WRONG_DETAILS" },
    headers: adminHeaders,
  };
  const reportQueue = "/admin/listing-reports";
  const openReport = await db.listingReport.create({
    data: {
      listingId: publishedRow.id,
      reporterId: editor.id,
      category: "NOT_AVAILABLE",
    },
  });
  const decideReport = {
    path: `${reportQueue}/${openReport.id}/status`,
    body: { status: "RESOLVED" },
    headers: adminHeaders,
  };
  const auditLog = "/admin/audit-events";
  const reportAndAuditRequests: Record<
    string,
    Record<string, ContractRequest>
  > = {
    reportListing: {
      200: newReport,
      400: { ...newReport, body: {} },
      401: { path: newReport.path, body: newReport.body },
      403: { ...newReport, headers: noGrantHeader },
      404: { ...newReport, path: `/listings/${missing}/reports` },
      // Already open after the 200 case.
      409: newReport,
      503: newReport,
    },
    listAdminListingReports: {
      200: { path: reportQueue, headers: adminHeaders },
      400: { path: `${reportQueue}?status=nope`, headers: adminHeaders },
      401: reportQueue,
      403: { path: reportQueue, headers: editorHeaders },
      503: { path: reportQueue, headers: adminHeaders },
    },
    decideAdminListingReport: {
      200: decideReport,
      400: { ...decideReport, body: { status: "OPEN" } },
      401: { path: decideReport.path, body: decideReport.body },
      403: { ...decideReport, headers: editorHeaders },
      404: {
        ...decideReport,
        path: `${reportQueue}/${missing}/status`,
      },
      // Already closed after the 200 case.
      409: decideReport,
      503: decideReport,
    },
    listAuditEvents: {
      200: { path: `${auditLog}?limit=1`, headers: adminHeaders },
      400: { path: `${auditLog}?limit=51`, headers: adminHeaders },
      401: auditLog,
      403: { path: auditLog, headers: editorHeaders },
      503: { path: auditLog, headers: adminHeaders },
    },
  };
  // Finance. The partner is synthetic and suspended again after the run.
  financePartnerId = (
    await db.financePartner.create({
      data: {
        name: `DEMO contract ${run}`,
        adapter: "fake",
        status: "APPROVED",
        purposes: ["LOAN", "INSURANCE"],
      },
    })
  ).id;
  // Its own person: the others have open deletion requests by now.
  const borrower = await db.user.create({
    data: {
      authIssuer: sessionIssuer,
      authProviderId: `contract_borrower_${run}`,
      status: "ACTIVE",
    },
  });
  await seedSessions(db, borrower.authProviderId);
  const borrowerHeaders = sessionHeaders(borrower.authProviderId);
  const contact = {
    contactName: "Synthetic Person",
    contactPhone: "9000000000",
    city: "DEMO City",
    consentVersion: "finance-draft-1",
    consents: [{ partnerId: financePartnerId, consent: true }],
  };
  const submission = (path: string, body: object) => {
    const request = { path, body, headers: borrowerHeaders };
    return {
      200: request,
      400: { ...request, body: { ...body, consents: [] } },
      401: { path, body },
      403: { ...request, headers: noGrantHeader },
      // The same request again, while the first is still waiting.
      409: request,
      503: request,
    };
  };
  const consentOn = async (userId: string) =>
    (
      await db.financeLead.create({
        data: {
          userId,
          purpose: "LOAN",
          consents: {
            create: {
              partnerId: financePartnerId,
              consentVersion: "finance-draft-1",
              // Already sent, so it does not block the submission cases.
              status: "SENT",
              sentAt: new Date(),
            },
          },
        },
        include: { consents: true },
      })
    ).consents[0]!;
  const mineConsent = await consentOn(borrower.id);
  const financeWithdraw = {
    path: `/me/finance-leads/consents/${mineConsent.id}/withdraw`,
    headers: borrowerHeaders,
  };
  const staffQueue = "/admin/finance-leads";
  const assign = {
    path: `${staffQueue}/${mineConsent.leadId}/assign`,
    body: { assigneeEmail: null },
    headers: adminHeaders,
  };
  const emi = {
    path: "/calculators/emi",
    body: { principalPaise: 100, annualRatePercent: 0, months: 1 },
  };
  const financeRequests: Record<string, Record<string, ContractRequest>> = {
    estimateEmi: { 200: emi, 400: { ...emi, body: {} } },
    listFinancePartners: {
      200: "/finance/partners?purpose=LOAN",
      400: "/finance/partners",
      503: "/finance/partners?purpose=LOAN",
    },
    createLoanLead: submission("/finance/leads/loan", {
      ...contact,
      loanAmountPaise: 100_000,
      tenureMonths: 12,
    }),
    createInsuranceLead: submission("/finance/leads/insurance", {
      ...contact,
      vehicle: "DEMO scooter",
    }),
    listMyFinanceLeads: mine("/me/finance-leads"),
    withdrawFinanceConsent: {
      200: financeWithdraw,
      400: {
        path: "/me/finance-leads/consents/bad-id/withdraw",
        headers: borrowerHeaders,
      },
      401: financeWithdraw.path,
      403: { ...financeWithdraw, headers: noGrantHeader },
      404: {
        ...financeWithdraw,
        path: `/me/finance-leads/consents/${missingId}/withdraw`,
      },
      503: financeWithdraw,
    },
    listAdminFinanceLeads: {
      200: { path: staffQueue, headers: adminHeaders },
      400: { path: `${staffQueue}?cursor=bad-id`, headers: adminHeaders },
      401: staffQueue,
      403: { path: staffQueue, headers: editorHeaders },
      503: { path: staffQueue, headers: adminHeaders },
    },
    assignFinanceLead: {
      200: assign,
      400: { ...assign, body: {} },
      401: { path: assign.path, body: assign.body },
      403: { ...assign, headers: editorHeaders },
      404: { ...assign, path: `${staffQueue}/${missingId}/assign` },
      409: {
        ...assign,
        body: { assigneeEmail: "nobody@example.test" },
      },
      503: assign,
    },
  };
  const shop = async (name: string) => {
    const subject = `contract_${name}_${run}`;
    await seedSessions(db, subject);
    const user = await db.user.create({
      data: {
        authIssuer: sessionIssuer,
        authProviderId: subject,
        status: "ACTIVE",
        roles: { create: { role: "USER", scopeType: "GLOBAL" } },
      },
    });
    return { id: user.id, headers: sessionHeaders(subject) };
  };
  const shopper = await shop("shopper");
  const payer = await shop("payer");
  const emptyHanded = await shop("empty");
  const orderCategory = await db.productCategory.create({
    data: { name: "DEMO Orders", slug: `contract-orders-${run}` },
  });
  const orderProduct = await db.product.create({
    data: {
      sku: `DEMO-ORDER-${run}`,
      slug: `demo-order-${run}`,
      name: "DEMO order product",
      description: "DEMO synthetic product.",
      categoryId: orderCategory.id,
      pricePaise: 1000n,
      taxClass: "DEMO",
      active: true,
      isDemo: true,
      inventory: { create: { onHand: 50 } },
    },
  });
  await db.cartItem.create({
    data: { userId: shopper.id, productId: orderProduct.id, quantity: 1 },
  });
  const seedOrder = (userId: string, status: "QUOTED" | "PAID") => {
    const providerPaymentId = `pay_${randomUUID()}`;
    return db.order.create({
      data: {
        userId,
        status,
        ...(status === "PAID"
          ? {
              paidAt: new Date(),
              providerPaymentId,
              payments: {
                create: {
                  providerPaymentId,
                  amountPaise: 10900n,
                  currency: "INR",
                  kind: "ORDER",
                },
              },
            }
          : {}),
        subtotalPaise: 1000n,
        shippingPaise: 9900n,
        taxIncludedPaise: 153n,
        totalPaise: 10900n,
        rulesVersion: "draft-2026-12-25",
        address: {
          name: "Demo Buyer",
          phone: "9000000000",
          line1: "1 Demo Street",
          city: "Demo City",
          state: "Karnataka",
          pincode: "560001",
        },
        expiresAt: new Date(Date.now() + 900_000),
        lines: {
          create: {
            productId: orderProduct.id,
            sku: orderProduct.sku,
            name: orderProduct.name,
            taxClass: "DEMO",
            taxRateBps: 1800,
            quantity: 1,
            unitPricePaise: 1000n,
            lineTotalPaise: 1000n,
          },
        },
      },
    });
  };
  const paidOrder = await seedOrder(shopper.id, "PAID");
  const payable = await seedOrder(payer.id, "QUOTED");
  const cancellable = await seedOrder(payer.id, "QUOTED");
  const staffCancellable = await seedOrder(payer.id, "QUOTED");
  const refund = await db.refund.create({
    data: {
      orderId: paidOrder.id,
      amountPaise: 100n,
      reason: "DEMO",
      requestedById: editor.id,
    },
  });
  const nil = "7f088e6e-32fd-4086-af08-0aef72dabef2";
  // Not money held, so the pending refunds above do not block resolving it.
  const flag = await db.orderReviewFlag.create({
    data: { orderId: paidOrder.id, reason: "REFUND_MISMATCH" },
  });
  const resolving = {
    path: `/admin/orders/${paidOrder.id}/review-flags/${flag.id}/resolve`,
    body: { note: "DEMO checked with the provider." },
    headers: adminHeaders,
  };
  const refundPath = `/admin/orders/${paidOrder.id}/refunds`;
  const refundBody = { amountPaise: "100", reason: "DEMO reason" };
  const keyed = (headers: Record<string, string>) => ({
    ...headers,
    "Idempotency-Key": randomUUID(),
  });
  refunding = {
    path: refundPath,
    body: refundBody,
    headers: keyed(adminHeaders),
  };
  /** The common refusals for one signed-in route. */
  const signedIn = (
    path: (id: string) => string,
    id: string,
    headers: Record<string, string>,
    refused: Record<string, string>,
    body?: unknown,
  ) => {
    const made = (target: string, as?: Record<string, string>) => ({
      path: path(target),
      ...(body === undefined ? {} : { body }),
      ...(as ? { headers: as } : {}),
    });
    return {
      200: made(id, headers),
      400: made("not-a-uuid", headers),
      401: made(id),
      403: made(id, refused),
      404: made(nil, headers),
      503: made(id, headers),
    };
  };
  const quoteBody = {
    address: {
      name: "Demo Buyer",
      phone: "9000000000",
      line1: "1 Demo Street",
      city: "Demo City",
      state: "Karnataka",
      pincode: "560001",
    },
  };
  const quoting = {
    path: "/checkout/quote",
    body: quoteBody,
    headers: shopper.headers,
  };
  const webhookBody = { event: `contract.${run}`, payload: {} };
  const delivery = {
    path: "/payments/webhook",
    body: webhookBody,
    headers: {
      "X-Razorpay-Signature": signWebhook(
        JSON.stringify(webhookBody),
        webhookSecret,
      ),
      "X-Razorpay-Event-Id": randomUUID(),
    },
  };
  const orderRequests: Record<string, Record<string, ContractRequest>> = {
    quoteCheckout: {
      200: quoting,
      400: { ...quoting, body: {} },
      401: { path: quoting.path, body: quoteBody },
      403: { ...quoting, headers: noGrantHeader },
      409: { ...quoting, headers: emptyHanded.headers },
      503: quoting,
    },
    payOrder: {
      ...signedIn(
        (id) => `/checkout/orders/${id}/pay`,
        payable.id,
        payer.headers,
        noGrantHeader,
        {},
      ),
      409: {
        path: `/checkout/orders/${paidOrder.id}/pay`,
        body: {},
        headers: shopper.headers,
      },
    },
    listOrders: {
      200: { path: "/orders", headers: shopper.headers },
      400: { path: "/orders?cursor=nope", headers: shopper.headers },
      401: "/orders",
      403: { path: "/orders", headers: noGrantHeader },
      503: { path: "/orders", headers: shopper.headers },
    },
    getOrder: signedIn(
      (id) => `/orders/${id}`,
      paidOrder.id,
      shopper.headers,
      noGrantHeader,
    ),
    cancelOrder: {
      ...signedIn(
        (id) => `/orders/${id}/cancel`,
        cancellable.id,
        payer.headers,
        noGrantHeader,
        {},
      ),
      409: {
        path: `/orders/${paidOrder.id}/cancel`,
        body: {},
        headers: shopper.headers,
      },
    },
    listAdminOrders: {
      200: { path: "/admin/orders?view=all", headers: adminHeaders },
      400: { path: "/admin/orders?view=nope", headers: adminHeaders },
      401: "/admin/orders",
      403: { path: "/admin/orders", headers: editorHeaders },
      503: { path: "/admin/orders", headers: adminHeaders },
    },
    getAdminOrder: signedIn(
      (id) => `/admin/orders/${id}`,
      paidOrder.id,
      adminHeaders,
      editorHeaders,
    ),
    reconcileAdminOrder: signedIn(
      (id) => `/admin/orders/${id}/reconcile`,
      paidOrder.id,
      adminHeaders,
      editorHeaders,
      {},
    ),
    cancelAdminOrder: {
      ...signedIn(
        (id) => `/admin/orders/${id}/cancel`,
        staffCancellable.id,
        adminHeaders,
        editorHeaders,
        {},
      ),
      409: {
        path: `/admin/orders/${paidOrder.id}/cancel`,
        body: {},
        headers: adminHeaders,
      },
    },
    requestAdminRefund: {
      200: refunding,
      // No Idempotency-Key.
      400: { path: refundPath, body: refundBody, headers: adminHeaders },
      401: { path: refundPath, body: refundBody },
      403: {
        path: refundPath,
        body: refundBody,
        headers: keyed(editorHeaders),
      },
      404: {
        path: `/admin/orders/${nil}/refunds`,
        body: refundBody,
        headers: keyed(adminHeaders),
      },
      409: {
        path: refundPath,
        body: { ...refundBody, amountPaise: "999999" },
        headers: keyed(adminHeaders),
      },
      503: refunding,
    },
    resolveOrderReviewFlag: {
      200: resolving,
      400: { ...resolving, body: {} },
      401: { path: resolving.path, body: resolving.body },
      403: { ...resolving, headers: editorHeaders },
      404: { ...resolving, path: resolving.path.replace(flag.id, nil) },
      // Already resolved by the 200 case.
      409: resolving,
      503: resolving,
    },
    decideAdminRefund: {
      ...signedIn(
        (id) => `/admin/refunds/${id}/decision`,
        refund.id,
        adminHeaders,
        editorHeaders,
        { decision: "REJECT" },
      ),
      // Already rejected by the 200 case.
      409: {
        path: `/admin/refunds/${refund.id}/decision`,
        body: { decision: "REJECT" },
        headers: adminHeaders,
      },
    },
    receivePaymentWebhook: {
      200: delivery,
      400: { path: delivery.path, body: webhookBody },
      503: delivery,
    },
  };
  requests = {
    ...reportAndAuditRequests,
    ...chargingRequests,
    ...financeRequests,
    ...orderRequests,
    ...deletionAdminRequests,
    ...articleRequests,
    ...verificationRequests,
    ...accountRequests,
    ...dealerRequests,
    ...cartRequests,
    ...leadRequests,
    ...enquiryRequests,
    ...moderationRequests,
    ...productRequests,
    ...editorRequests,
    ...listingRequests,
    presignMediaUpload: {
      200: {
        path: "/media/presign",
        body: { contentType: "image/png", sizeBytes: image.length },
        headers: authorizationHeader,
      },
      400: { path: "/media/presign", body: {}, headers: authorizationHeader },
      401: { path: "/media/presign", body: {} },
      403: {
        path: "/media/presign",
        body: { contentType: "image/png", sizeBytes: 1 },
        headers: noGrantHeader,
      },
      503: {
        path: "/media/presign",
        body: { contentType: "image/png", sizeBytes: 1 },
        headers: authorizationHeader,
      },
    },
    completeMediaUpload: {
      200: {
        path: `/media/${pending.id}/complete`,
        body: {},
        headers: authorizationHeader,
      },
      400: {
        path: "/media/not-a-uuid/complete",
        body: {},
        headers: authorizationHeader,
      },
      401: { path: `/media/${pending.id}/complete`, body: {} },
      403: {
        path: `/media/${pending.id}/complete`,
        body: {},
        headers: noGrantHeader,
      },
      404: {
        path: "/media/7f088e6e-32fd-4086-af08-0aef72dabef2/complete",
        body: {},
        headers: authorizationHeader,
      },
      503: {
        path: `/media/${pending.id}/complete`,
        body: {},
        headers: authorizationHeader,
      },
    },
    getMediaReadUrl: {
      200: {
        path: `/media/${ready.id}/read-url`,
        headers: authorizationHeader,
      },
      400: { path: "/media/not-a-uuid/read-url", headers: authorizationHeader },
      401: `/media/${ready.id}/read-url`,
      403: { path: `/media/${ready.id}/read-url`, headers: noGrantHeader },
      404: {
        path: "/media/7f088e6e-32fd-4086-af08-0aef72dabef2/read-url",
        headers: authorizationHeader,
      },
      503: {
        path: `/media/${ready.id}/read-url`,
        headers: authorizationHeader,
      },
    },
    checkResourceAccess: {
      200: {
        path: `/auth/access/account/${authorizationUser.id}`,
        headers: authorizationHeader,
      },
      400: {
        path: "/auth/access/account/not-a-uuid",
        headers: authorizationHeader,
      },
      401: `/auth/access/account/${authorizationUser.id}`,
      403: {
        path: "/auth/access/account/7f088e6e-32fd-4086-af08-0aef72dabef2",
        headers: authorizationHeader,
      },
    },
    getAuthSession: {
      200: {
        path: "/auth/session",
        headers: {
          ...sessionHeaders(`contract_probe_${run}`),
        },
      },
      401: "/auth/session",
    },
    calculateEvSavings: {
      200: {
        path: "/calculators/ev-savings",
        body: {
          monthlyKm: 1000,
          fuelPriceInrPerLitre: 100,
          iceKmPerLitre: 15,
          evKwhPerKm: 0.15,
          electricityInrPerKwh: 8,
        },
      },
      400: { path: "/calculators/ev-savings", body: {} },
    },
    getLiveness: { 200: "/health/live" },
    getReadiness: { 200: "/health/ready", 503: "/health/ready" },
    listBrands: { 200: "/brands" },
    listModels: {
      200: `/models?brandId=${brand.id}&limit=1`,
      400: "/models?limit=500",
    },
    getModel: {
      200: `/brands/${brand.slug}/models/${m.slug}`,
      404: `/brands/${brand.slug}/models/no-such-model`,
    },
    compareVariants: {
      200: `/compare?variantIds=${v.id},${v2.id}`,
      400: `/compare?variantIds=${v.id}`,
      404: `/compare?variantIds=${v.id},3f1c2a9e-8b7d-4c6e-9a1b-2d3e4f5a6b7c`,
    },
    getVariant: {
      200: `/variants/${v.id}`,
      400: "/variants/not-a-uuid",
      404: "/variants/3f1c2a9e-8b7d-4c6e-9a1b-2d3e4f5a6b7c",
    },
    getPublicProduct: {
      200: `/products/${contractProductSlug}`,
      400: `/products/${contractProductSlug}?variantId=nope`,
      404: "/products/demo-does-not-exist",
    },
    getPublicProductPhoto: {
      200: `/products/${contractProductSlug}/photos/${productPhotoId}`,
      400: `/products/${contractProductSlug}/photos/nope`,
      404: `/products/${contractProductSlug}/photos/${randomUUID()}`,
      503: `/products/${contractProductSlug}/photos/${productPhotoId}`,
    },
    listPublicProducts: {
      200: "/products",
      400: "/products?limit=500",
    },
    listPublicListings: {
      200: `/listings?brandSlug=${listingBrand.slug}&limit=1`,
      400: "/listings?limit=500",
    },
    getPublicListingPreview: {
      200: `/used-evs/${publishedRow.slug}/photos/${publishedRow.media[0]!.id}`,
      400: `/used-evs/${publishedRow.slug}/photos/not-a-uuid`,
      404: `/used-evs/${editRow.slug}/photos/${editRow.media[0]!.id}`,
      503: `/used-evs/${publishedRow.slug}/photos/${publishedRow.media[0]!.id}`,
    },
    getPublicSellerProfile: {
      200: `/sellers/${sellerPublicId}`,
      400: "/sellers/not-a-uuid",
      404: "/sellers/7f088e6e-32fd-4086-af08-0aef72dabef2",
    },
    getPublicDealerProfile: {
      200: `/dealers/${dealerOrg.id}`,
      400: "/dealers/not-a-uuid",
      404: "/dealers/7f088e6e-32fd-4086-af08-0aef72dabef2",
    },
    getPublicListing: {
      200: `/used-evs/${publishedRow.slug}`,
      400: "/used-evs/INVALID_SLUG!",
      404: "/used-evs/no-such-published-listing",
    },
  };
}, 30_000);

afterAll(async () => {
  await db.financePartner.update({
    where: { id: financePartnerId },
    data: { status: "SUSPENDED" },
  });
  await app.close();
  await storage.close();
  await cleanup();
  await db.$disconnect();
});

interface Layer {
  route?: { path: string; methods: Record<string, boolean> };
}

function servedRoutes(): string[] {
  // Express 5 keeps its route table on `router.stack`; read-only use.
  const express = app.getHttpAdapter().getInstance() as unknown as {
    router: { stack: Layer[] };
  };
  return express.router.stack
    .filter(
      (layer) =>
        layer.route &&
        layer.route.path !== `/${API_PREFIX}/dev/email-auth/:operation`,
    )
    .flatMap((layer) =>
      Object.keys(layer.route!.methods).map(
        (method) => `${method} ${layer.route!.path}`,
      ),
    )
    .sort();
}

describe("API contract", () => {
  it("serves exactly the documented routes", () => {
    const documented = routes
      .map(
        (r) =>
          `${r.method} /${API_PREFIX}${r.path.replace(/\{(\w+)\}/g, ":$1")}`,
      )
      .sort();
    expect(servedRoutes()).toEqual(documented);
  });

  it("has a request for every documented response", () => {
    for (const route of routes) {
      for (const status of Object.keys(route.responses)) {
        expect(
          requests[route.operationId]?.[status === "429" ? "200" : status],
          `${route.operationId} ${status}`,
        ).toBeDefined();
      }
    }
  });

  for (const route of routes) {
    for (const [status, response] of Object.entries(route.responses)) {
      it(`${route.operationId} ${status} matches its schema`, async () => {
        dependencyUp = !(
          route.operationId === "getReadiness" && status === "503"
        );
        // A limited request is otherwise the successful one.
        limited = status === "429";
        const selected =
          requests[route.operationId]![status] ??
          requests[route.operationId]![limited ? "200" : status]!;
        const request =
          typeof selected === "string" ? { path: selected } : selected;
        const originalMedia = config.media;
        if (route.tag === "media" && status === "503")
          config.media = { mode: "disabled" };
        const failureMock =
          route.tag === "catalogue-editor" && status === "503"
            ? vi
                .spyOn(app.get(CatalogueEditorService), "run")
                .mockRejectedValueOnce(new ServiceUnavailableException())
            : route.tag === "seller-listings" && status === "503"
              ? vi
                  .spyOn(app.get(ListingService), "run")
                  .mockRejectedValueOnce(new ServiceUnavailableException())
              : route.tag === "enquiries" && status === "503"
                ? vi
                    .spyOn(app.get(EnquiryService), "run")
                    .mockRejectedValueOnce(new ServiceUnavailableException())
                : route.tag === "listing-moderation" && status === "503"
                  ? vi
                      .spyOn(app.get(ListingModerationService), "run")
                      .mockRejectedValueOnce(new ServiceUnavailableException())
                  : undefined;
        const reportMock =
          route.tag === "listing-reports" && status === "503"
            ? vi
                .spyOn(app.get(ListingReportService), "run")
                .mockRejectedValueOnce(new ServiceUnavailableException())
            : undefined;
        const auditMock =
          route.tag === "audit" && status === "503"
            ? vi
                .spyOn(app.get(AuditAdminService), "list")
                .mockRejectedValueOnce(new ServiceUnavailableException())
            : undefined;
        const productMock =
          route.tag === "product-admin" && status === "503"
            ? vi
                .spyOn(app.get(ProductAdminService), "run")
                .mockRejectedValueOnce(new ServiceUnavailableException())
            : undefined;
        const cartMock =
          route.tag === "commerce" && status === "503"
            ? vi
                .spyOn(app.get(CartService), "run")
                .mockRejectedValueOnce(new ServiceUnavailableException())
            : undefined;
        // The last step of every checkout route, so the refusal is real.
        const orderMock =
          status !== "503"
            ? undefined
            : route.tag === "checkout" || route.tag === "order-admin"
              ? vi
                  .spyOn(
                    app.get<unknown, { guard: () => Promise<unknown> }>(
                      route.tag === "checkout"
                        ? CheckoutService
                        : OrdersAdminService,
                    ),
                    "guard",
                  )
                  .mockRejectedValueOnce(new ServiceUnavailableException())
              : route.tag === "payments"
                ? vi
                    .spyOn(app.get(WebhookService), "receive")
                    .mockRejectedValueOnce(new ServiceUnavailableException())
                : undefined;
        const articleMock =
          route.tag === "editorial" && status === "503"
            ? vi
                .spyOn(app.get(ArticleEditorService), "run")
                .mockRejectedValueOnce(new ServiceUnavailableException())
            : undefined;
        const verificationMock =
          route.tag === "verification-admin" && status === "503"
            ? vi
                .spyOn(app.get(VerificationAdminService), "run")
                .mockRejectedValueOnce(new ServiceUnavailableException())
            : undefined;
        const accountMock =
          route.tag === "account" && status === "503"
            ? vi
                .spyOn(app.get(AccountService), "run")
                .mockRejectedValueOnce(new ServiceUnavailableException())
            : undefined;
        const deletionMock =
          route.tag === "account-admin" && status === "503"
            ? vi
                .spyOn(app.get(DeletionAdminService), "run")
                .mockRejectedValueOnce(new ServiceUnavailableException())
            : undefined;
        const chargingMock =
          route.tag === "charging" && status === "503"
            ? vi
                .spyOn(
                  app.get(ChargingService),
                  route.operationId === "listChargingStations"
                    ? "list"
                    : route.operationId === "getChargingStation"
                      ? "station"
                      : "report",
                )
                .mockRejectedValueOnce(new ServiceUnavailableException())
            : undefined;
        const financeMocks =
          route.tag === "finance" && status === "503"
            ? [
                vi.spyOn(app.get(FinanceService), "partners"),
                vi.spyOn(app.get(FinanceService), "submit"),
                vi.spyOn(app.get(AdminFinanceService), "run"),
              ].map((spy) =>
                spy.mockRejectedValue(new ServiceUnavailableException()),
              )
            : [];
        const dealerMock =
          route.tag === "dealers" && status === "503"
            ? vi
                .spyOn(app.get(DealerService), "run")
                .mockRejectedValueOnce(new ServiceUnavailableException())
            : undefined;
        if (route.operationId === "createDealerInvite" && status === "409") {
          const { id } = await db.dealerInvite.findFirstOrThrow({
            where: { codeHash: inviteCapHash },
          });
          const row = await db.dealerInvite.findUniqueOrThrow({
            where: { id },
          });
          await db.dealerInvite.createMany({
            data: Array.from({ length: 20 }, () => ({
              dealerId: row.dealerId,
              role: "STAFF" as const,
              codeHash: createHash("sha256").update(randomUUID()).digest("hex"),
              createdById: row.createdById,
              expiresAt: row.expiresAt,
            })),
          });
        }
        const previewOutage =
          ["getPublicListingPreview", "getPublicProductPhoto"].includes(
            route.operationId,
          ) && status === "503";
        if (previewOutage) storage.fail(true);
        const res = await fetch(`${base}${request.path}`, {
          method: route.method.toUpperCase(),
          headers: {
            ...("body" in request
              ? { "Content-Type": "application/json" }
              : {}),
            ...("headers" in request ? request.headers : {}),
          },
          ...("body" in request
            ? {
                body: JSON.stringify(request.body),
              }
            : {}),
        });
        if (previewOutage) storage.fail(false);
        failureMock?.mockRestore();
        productMock?.mockRestore();
        reportMock?.mockRestore();
        auditMock?.mockRestore();
        articleMock?.mockRestore();
        cartMock?.mockRestore();
        verificationMock?.mockRestore();
        accountMock?.mockRestore();
        deletionMock?.mockRestore();
        dealerMock?.mockRestore();
        chargingMock?.mockRestore();
        for (const mock of financeMocks) mock.mockRestore();
        orderMock?.mockRestore();
        config.media = originalMedia;
        dependencyUp = true;
        limited = false;
        expect(res.status).toBe(Number(status));
        if (status === "429") expect(res.headers.get("retry-after")).toBe("1");
        if ("mediaType" in response) {
          expect(res.headers.get("content-type")).toBe(response.mediaType);
          expect(res.headers.get("cache-control")).toBe("private, no-store");
          expect(res.headers.get("x-content-type-options")).toBe("nosniff");
          expect(Buffer.from(await res.arrayBuffer())).toEqual(syntheticWebp);
          return;
        }
        const body: unknown = await res.json();
        const parsed = response.schema.safeParse(body);
        expect(parsed.success, JSON.stringify(parsed.error?.issues)).toBe(true);
      });
    }
  }

  it("advertises a preview only through its listing path and revokes it after archive", async () => {
    const detail = pathOf(requests.getPublicListing!["200"]!);
    const preview = pathOf(requests.getPublicListingPreview!["200"]!);
    const response = await fetch(`${base}${detail}`);
    expect(await response.json()).toMatchObject({
      data: { media: [{ previewPath: `/${API_PREFIX}${preview}` }] },
    });
    const foreignPhoto = pathOf(requests.getPublicListingPreview!["404"]!)
      .split("/")
      .at(-1)!;
    expect(
      (await fetch(`${base}${detail}/photos/${foreignPhoto}`)).status,
    ).toBe(404);
    await db.$transaction(async (tx) => {
      const requestId = randomUUID();
      await tx.$queryRaw`SELECT set_config('evone.actor_id', ${archiveTarget.sellerId}, true), set_config('evone.request_id', ${requestId}, true)`;
      await tx.listing.update({
        where: { id: archiveTarget.id },
        data: { status: "ARCHIVED", version: { increment: 1 } },
      });
    });
    const archived = await fetch(`${base}${preview}`);
    expect(archived.status).toBe(404);
    expect(archived.headers.get("cache-control")).toBe("private, no-store");
  });

  it("refunds once per Idempotency-Key, and only that order's payments", async () => {
    const send = async (body: unknown, headers = refunding.headers) =>
      (
        await fetch(`${base}${refunding.path}`, {
          method: "POST",
          headers: { ...headers, "Content-Type": "application/json" },
          body: JSON.stringify(body),
        })
      ).status;
    const refunds = () => db.refund.count();
    const before = await refunds();
    const body = refunding.body as Record<string, unknown>;
    expect(await send(body)).toBe(200);
    expect(await send({ ...body, amountPaise: "101" })).toBe(409);
    expect(
      await send(
        { ...body, paymentId: randomUUID() },
        { ...refunding.headers, "Idempotency-Key": randomUUID() },
      ),
    ).toBe(404);
    expect(await refunds()).toBe(before);
  });

  it("errors use the contract error envelope", async () => {
    const res = await fetch(`${base}/no-such-route`);
    expect(res.status).toBe(404);
    const body: unknown = await res.json();
    expect(() => ErrorEnvelope.parse(body)).not.toThrow();
  });
});
