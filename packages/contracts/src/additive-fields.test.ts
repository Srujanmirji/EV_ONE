import { describe, expect, it } from "vitest";
import * as c from "./index.js";
import { buildOpenApiDocument } from "./openapi.js";

const id = "3f1c2a9e-8b7d-4c6e-9a1b-2d3e4f5a6b7c";
const at = "2026-12-27T10:00:00.000Z";
const meta = { requestId: id };
const ok = (
  schema: { safeParse(v: unknown): { success: boolean } },
  v: object,
) => schema.safeParse(v).success;

const route = (operationId: string) => {
  const found = c.routes.find((r) => r.operationId === operationId);
  if (!found) throw new Error(`missing route ${operationId}`);
  return found;
};
const accepts = (
  operationId: string,
  part: "query" | "body" | "params",
  value: object,
) => route(operationId)[part]!.safeParse(value).success;

describe("new operations", () => {
  it.each([
    ["takeDownListing", "post", "/admin/listings/{id}/take-down", 409],
    ["reportListing", "post", "/listings/{id}/reports", 409],
    ["listAdminListingReports", "get", "/admin/listing-reports", 403],
    [
      "decideAdminListingReport",
      "post",
      "/admin/listing-reports/{id}/status",
      409,
    ],
    ["listAuditEvents", "get", "/admin/audit-events", 400],
    [
      "resolveOrderReviewFlag",
      "post",
      "/admin/orders/{id}/review-flags/{flagId}/resolve",
      409,
    ],
  ] as const)("%s", (operationId, method, path, status) => {
    const r = route(operationId);
    expect(r).toMatchObject({ method, path, sessionAuth: true });
    expect(Object.keys(r.responses)).toContain(String(status));
    expect(r.responses[429]).toBeDefined();
  });

  it("takes down with the same reason rules as a rejection", () => {
    const body = { version: 1, reason: "  Photos are of another car  " };
    expect(accepts("takeDownListing", "body", body)).toBe(true);
    expect(
      accepts("takeDownListing", "body", { version: 1, reason: " short " }),
    ).toBe(false);
    expect(accepts("takeDownListing", "body", { ...body, extra: 1 })).toBe(
      false,
    );
  });

  it("requires a note only for an OTHER listing report", () => {
    expect(
      accepts("reportListing", "body", { category: "NOT_AVAILABLE" }),
    ).toBe(true);
    expect(accepts("reportListing", "body", { category: "OTHER" })).toBe(false);
    expect(
      accepts("reportListing", "body", {
        category: "OTHER",
        note: "Seller asked for a deposit",
      }),
    ).toBe(true);
    expect(c.AdminListingReportQuery.parse({}).status).toBe("OPEN");
  });

  it("never carries the reporter in the staff view", () => {
    const report = {
      id,
      listingId: id,
      listingSlug: "demo-x",
      listingTitle: null,
      category: "COPIED_PHOTOS",
      status: "OPEN",
      note: null,
      createdAt: at,
      triagedAt: null,
    };
    expect(ok(c.AdminListingReport, report)).toBe(true);
    expect(ok(c.AdminListingReport, { ...report, email: "a@b.test" })).toBe(
      false,
    );
  });

  it("filters audit events and rejects bad filters", () => {
    const list = (q: object) => accepts("listAuditEvents", "query", q);
    expect(
      list({
        action: "AUDIT_READ",
        outcome: "DENIED",
        actorId: id,
        resourceId: id,
        from: at,
        to: at,
        cursor: id,
        limit: "50",
      }),
    ).toBe(true);
    expect(list({ limit: "51" })).toBe(false);
    expect(list({ action: "NOPE" })).toBe(false);
    expect(list({ from: "yesterday" })).toBe(false);
    const event = {
      id,
      createdAt: at,
      action: "LISTING_TAKE_DOWN",
      outcome: "ALLOWED",
      actorId: null,
      resourceId: null,
      requestId: id,
    };
    expect(ok(c.AuditEvent, event)).toBe(true);
    expect(ok(c.AuditEvent, { ...event, scopeId: id })).toBe(false);
  });

  it("requires an Idempotency-Key header on refund requests only", () => {
    const paths = (
      buildOpenApiDocument() as {
        paths: Record<string, Record<string, { parameters?: object[] }>>;
      }
    ).paths;
    expect(
      paths["/admin/orders/{id}/refunds"]?.post?.parameters,
    ).toContainEqual(
      expect.objectContaining({
        name: "Idempotency-Key",
        in: "header",
        required: true,
        schema: expect.objectContaining({ format: "uuid" }) as unknown,
      }),
    );
    expect(JSON.stringify(paths).match(/"in":"header"/g)).toHaveLength(1);
  });
});

describe("additive inputs stay on their own routes", () => {
  it("adds the moderation status filter to the staff queue only", () => {
    expect(c.ModerationListingQuery.parse({}).status).toBe("PENDING_REVIEW");
    expect(
      accepts("listListingReviewQueue", "query", { status: "PUBLISHED" }),
    ).toBe(true);
    expect(
      accepts("listListingReviewQueue", "query", { status: "DRAFT" }),
    ).toBe(false);
    expect(accepts("listOwnListings", "query", { status: "PUBLISHED" })).toBe(
      false,
    );
  });

  it("adds the correction note to submit, not discard", () => {
    const body = { version: 1, correctionNote: "Fixed the price" };
    expect(accepts("submitArticle", "body", body)).toBe(true);
    expect(accepts("submitArticle", "body", { version: 1 })).toBe(true);
    expect(
      accepts("submitArticle", "body", { version: 1, correctionNote: " " }),
    ).toBe(false);
    expect(
      accepts("submitArticle", "body", {
        version: 1,
        correctionNote: "x".repeat(501),
      }),
    ).toBe(false);
    expect(accepts("discardArticleCorrection", "body", body)).toBe(false);
  });

  it("accepts the new list filters", () => {
    expect(
      accepts("listPublicListings", "query", { sellerType: "DEALER" }),
    ).toBe(true);
    expect(
      accepts("listPublicListings", "query", { sellerType: "ADMIN" }),
    ).toBe(false);
    expect(
      accepts("listCatalogueDrafts", "query", { status: "IN_REVIEW" }),
    ).toBe(true);
    expect(accepts("listAdminArticles", "query", { status: "IN_REVIEW" })).toBe(
      true,
    );
    expect(accepts("listDealerInventory", "query", { status: "SOLD" })).toBe(
      true,
    );
    for (const op of ["listAdminDealers", "listDealerEnquiries"]) {
      expect(accepts(op, "query", {})).toBe(true);
      expect(accepts(op, "query", { cursor: id, limit: "50" })).toBe(true);
      expect(accepts(op, "query", { limit: "51" })).toBe(false);
      expect(route(op).responses[400]).toBeDefined();
    }
    expect(accepts("listArticles", "query", { q: " ev " })).toBe(true);
    expect(accepts("listArticles", "query", { q: " e " })).toBe(false);
    expect(accepts("listArticles", "query", { q: "x".repeat(81) })).toBe(false);
    expect(accepts("listArticles", "query", { q: "a\u0000b" })).toBe(false);
  });

  it("requires a note to resolve a review flag", () => {
    const resolve = (b: object) => accepts("resolveOrderReviewFlag", "body", b);
    expect(resolve({ note: "Refunded in full" })).toBe(true);
    expect(resolve({ note: "  " })).toBe(false);
    expect(resolve({ note: "x".repeat(501) })).toBe(false);
    expect(
      accepts("requestAdminRefund", "body", {
        amountPaise: "100",
        reason: "Paid twice",
        paymentId: id,
      }),
    ).toBe(true);
  });
});

describe("new response fields are optional", () => {
  it("on enquiries", () => {
    const old = { id, listingId: id, status: "NEW", createdAt: at };
    expect(ok(c.Enquiry, old)).toBe(true);
    expect(ok(c.Enquiry, { ...old, message: "Hi", listingSlug: null })).toBe(
      true,
    );
  });

  it("puts dealer cursors in meta without changing data or plain meta", () => {
    for (const schema of [
      c.AdminDealerListResponse,
      c.DealerEnquiryListResponse,
    ]) {
      expect(ok(schema, { data: [], meta })).toBe(true);
      expect(ok(schema, { data: [], meta: { ...meta, nextCursor: id } })).toBe(
        true,
      );
    }
    expect(ok(c.Meta, { ...meta, nextCursor: id })).toBe(false);
  });

  it("on catalogue drafts", () => {
    const item = { id, name: "DEMO", version: 1, status: "DRAFT" };
    const list = (row: object) => ({
      data: { role: "ADMIN", items: [row], nextCursor: null },
      meta,
    });
    expect(ok(c.CatalogueDraftListResponse, list(item))).toBe(true);
    expect(
      ok(c.CatalogueDraftListResponse, list({ ...item, kind: "CORRECTION" })),
    ).toBe(true);
    const view = c.CatalogueDraftView.shape;
    for (const field of [view.kind, view.baseDocument, view.changeNote])
      expect(field.safeParse(undefined).success).toBe(true);
  });

  it("on consents, for the owner only", () => {
    const lead = {
      id,
      purpose: "LOAN",
      createdAt: at,
      consents: [
        {
          id,
          partnerName: "Demo partner",
          consentVersion: "v",
          consentedAt: at,
          withdrawnAt: null,
          status: "QUEUED",
        },
      ],
    };
    const withText = {
      ...lead,
      consents: [{ ...lead.consents[0], consentText: null }],
    };
    expect(ok(c.FinanceLead, lead)).toBe(true);
    expect(ok(c.FinanceLead, withText)).toBe(true);
    const staff = { assignment: "NONE", contact: null };
    expect(ok(c.AdminFinanceLead, { ...lead, ...staff })).toBe(true);
    expect(ok(c.AdminFinanceLead, { ...withText, ...staff })).toBe(false);
  });

  it("on orders, keeping staff and customer fields apart", () => {
    const view = {
      id,
      status: "PAID",
      createdAt: at,
      expiresAt: at,
      paidAt: at,
      cancelledAt: null,
      currency: "INR",
      subtotalPaise: "1",
      shippingPaise: "0",
      taxIncludedPaise: "0",
      totalPaise: "1",
      refundedPaise: "0",
      draftRules: true,
      rulesVersion: "v",
      returnsNote: "n",
      lines: [],
    };
    const order = {
      ...view,
      address: {
        name: "Demo Buyer",
        phone: "9000000000",
        line1: "Demo street",
        city: "Demo",
        state: "Demo",
        pincode: "560001",
      },
      payment: null,
    };
    const admin = {
      ...view,
      accountId: id,
      reviewReason: null,
      providerOrderId: null,
      providerPaymentId: null,
      refunds: [],
    };
    const payments = [
      {
        id,
        kind: "MISMATCH",
        providerPaymentId: "pay_demo",
        amountPaise: "1",
        currency: "USD",
        refundedPaise: "0",
        recordedAt: at,
      },
    ];
    const reviewFlags = [
      {
        id,
        reason: "Paid twice",
        paymentId: null,
        createdAt: at,
        resolvedAt: null,
        resolutionNote: null,
      },
    ];
    expect(ok(c.Order, order)).toBe(true);
    expect(ok(c.Order, { ...order, paymentUnderReview: true })).toBe(true);
    expect(ok(c.Order, { ...order, payments })).toBe(false);
    expect(ok(c.AdminOrder, admin)).toBe(true);
    expect(ok(c.AdminOrder, { ...admin, payments, reviewFlags })).toBe(true);
    expect(ok(c.AdminOrder, { ...admin, paymentUnderReview: true })).toBe(
      false,
    );
  });

  it("on the moderation view", () => {
    const old = {
      id,
      version: 1,
      status: "PUBLISHED",
      updatedAt: at,
      vehicle: null,
      year: null,
      odometerKm: null,
      city: null,
      askingPricePaise: null,
      ownershipCount: null,
      conditionNotes: null,
      photos: [],
      history: [],
      reviews: [],
    };
    const duplicate = {
      id,
      slug: "demo-x",
      status: "PUBLISHED",
      city: null,
      odometerKm: null,
      year: null,
    };
    expect(ok(c.ModerationListing, old)).toBe(true);
    expect(
      ok(c.ModerationListing, {
        ...old,
        declaration: { version: "v1", declaredAt: at },
        possibleDuplicates: [duplicate],
        reviews: [{ decision: "TAKE_DOWN", reason: "r", reviewerId: id, at }],
      }),
    ).toBe(true);
    expect(
      ok(c.ModerationListing, {
        ...old,
        possibleDuplicates: Array(6).fill(duplicate),
      }),
    ).toBe(false);
    const item = {
      id,
      version: 1,
      vehicle: null,
      city: null,
      submittedAt: at,
    };
    for (const items of [[item], [{ ...item, status: "PUBLISHED" }]])
      expect(
        ok(c.ModerationListingListResponse, {
          data: { items, nextCursor: null },
          meta,
        }),
      ).toBe(true);
  });

  it("on articles, photos and the export", () => {
    const article = {
      slug: "demo",
      title: "t",
      summary: "s",
      category: "NEWS",
      byline: "b",
      publishedAt: at,
      correctedAt: null,
      isDemo: true,
      body: "body",
      citations: [],
    };
    expect(ok(c.PublicArticle, article)).toBe(true);
    expect(ok(c.PublicArticle, { ...article, correctionNote: null })).toBe(
      true,
    );
    const { body, citations, ...summary } = article;
    void [body, citations];
    expect(ok(c.PublicArticleSummary, summary)).toBe(true);
    expect(
      ok(c.PublicArticleSummary, { ...summary, correctionNote: "n" }),
    ).toBe(false);
    expect(
      c.ArticleView.shape.correctionNote.safeParse(undefined).success,
    ).toBe(true);
    const photo = c.AdminProduct.shape.photos.element;
    expect(ok(photo, { id, alt: "a" })).toBe(true);
    expect(ok(photo, { id, alt: "a", previewUrl: null })).toBe(true);
    expect(
      c.AccountExportResponse.shape.data.shape.listingReports.safeParse(
        undefined,
      ).success,
    ).toBe(true);
  });
});
