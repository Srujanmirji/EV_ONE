import {
  AccountExportResponse,
  ConsentListResponse,
  ConsentParams,
  ConsentResponse,
  DeletionRequestResponse,
  MyProfileResponse,
  MyProfileUpdateRequest,
  AdminDeletionDecision,
  AdminDeletionListResponse,
  AdminDeletionParams,
  AdminDeletionQuery,
  AdminDeletionResponse,
} from "./account.js";
import {
  AdminFinanceAssignRequest,
  AdminFinanceLeadListResponse,
  AdminFinanceLeadParams,
  AdminFinanceLeadQuery,
  AdminFinanceLeadResponse,
  EmiRequest,
  EmiResponse,
  FinanceConsentParams,
  FinanceLeadListResponse,
  FinanceLeadResponse,
  FinancePartnerListResponse,
  FinancePartnerQuery,
  InsuranceLeadRequest,
  LoanLeadRequest,
} from "./finance.js";
import { CartItemParams, CartItemRequest, CartResponse } from "./cart.js";
import {
  AdminChargerReportDecision,
  AdminChargerReportListResponse,
  AdminChargerReportParams,
  AdminChargerReportQuery,
  AdminChargerReportResponse,
  ChargerListQuery,
  ChargerListResponse,
  ChargerReportCreate,
  ChargerReportResponse,
  ChargerStationParams,
  ChargerStationResponse,
} from "./charging.js";
import {
  AdminOrderListQuery,
  AdminOrderDetailResponse,
  AdminOrderListResponse,
  AdminOrderResponse,
  AdminRefundDecision,
  AdminRefundHeaders,
  AdminRefundRequest,
  OrderReviewFlagParams,
  OrderReviewResolveRequest,
  CheckoutQuoteRequest,
  OrderListQuery,
  OrderListResponse,
  OrderParams,
  OrderResponse,
  PaymentWebhookResponse,
} from "./orders.js";
import {
  AdminDealerDecisionRequest,
  AdminDealerListResponse,
  AdminDealerResponse,
  DealerApplicationRequest,
  DealerDoneResponse,
  AdminDealerQuery,
  DealerEnquiryActionRequest,
  DealerEnquiryQuery,
  DealerEnquiryListResponse,
  DealerEnquiryParams,
  DealerEnquiryResponse,
  DealerInventoryActionRequest,
  DealerInventoryItemResponse,
  DealerInventoryQuery,
  DealerInventoryResponse,
  DealerInviteAcceptRequest,
  DealerInviteParams,
  DealerInviteRequest,
  DealerInviteResponse,
  DealerListingParams,
  DealerMemberParams,
  DealerMembershipListResponse,
  DealerMembershipResponse,
  DealerParams,
  DealerTeamResponse,
} from "./dealers.js";
import {
  ListingCreateRequest,
  ListingSaveRequest,
  ListingSubmitRequest,
  ListingStatusRequest,
  ListingAttachRequest,
  ListingPhotoEditRequest,
  ListingPhotoDeleteRequest,
  ListingParams,
  ListingPhotoParams,
  PublicListingDetailResponse,
  PublicListingListQuery,
  PublicListingListResponse,
  PublicListingPathParams,
  PublicDealerProfileResponse,
  PublicProfileParams,
  PublicSellerProfileResponse,
  PublicListingPreviewParams,
  SellerListQuery,
  SellerListingResponse,
  SellerListingListResponse,
} from "./listings.js";
import {
  BuyerEnquiryListResponse,
  EnquiryCreateRequest,
  EnquiryParams,
  EnquiryResponse,
  FavouriteListResponse,
  FavouriteParams,
  FavouriteRequest,
  FavouriteStateResponse,
  SellerEnquiryActionRequest,
  SellerEnquiryListResponse,
} from "./enquiries.js";
import {
  AdminProductListResponse,
  AdminProductResponse,
  ProductCategoryCreateRequest,
  ProductCategoryResponse,
  ProductChangeRequest,
  ProductCreateRequest,
  ProductListQuery,
  ProductParams,
  ProductVariantListResponse,
  ProductVariantQuery,
} from "./product-admin.js";
import {
  PublicProductDetailQuery,
  PublicProductDetailResponse,
  PublicProductListQuery,
  PublicProductListResponse,
  PublicProductPathParams,
  PublicProductPhotoParams,
} from "./public-products.js";
import {
  InspectionPartnerCreateRequest,
  InspectionPartnerListResponse,
  InspectionPartnerResponse,
  InspectionPartnerStatusRequest,
  VerificationListingFactsResponse,
  VerificationListQuery,
  VerificationParams,
  VerificationRecordListResponse,
  VerificationRecordResponse,
  VerificationSubmitRequest,
} from "./verification-admin.js";
import {
  ListingApproveRequest,
  ListingRejectRequest,
  ListingTakeDownRequest,
  ModerationListingQuery,
  ModerationListingListResponse,
  ModerationListingResponse,
} from "./listing-moderation.js";
import {
  ArticleAdminListResponse,
  ArticleAdminQuery,
  ArticleCreate,
  ArticleParams,
  ArticleResponse,
  ArticleReview,
  ArticleSave,
  ArticleSubmit,
  ArticleSubmitRequest,
  ArticleUnpublish,
  PublicArticleListQuery,
  PublicArticleListResponse,
  PublicArticlePathParams,
  PublicArticleResponse,
} from "./articles.js";
import {
  CatalogueDraftCreate,
  CatalogueDraftSave,
  CatalogueDraftSubmit,
  CatalogueDraftReview,
  CatalogueDraftParams,
  CatalogueDraftQuery,
  CatalogueDraftResponse,
  CatalogueDraftListResponse,
} from "./catalogue-editor.js";
import {
  MediaUploadRequest,
  MediaUploadResponse,
  MediaCompleteRequest,
  MediaCompleteResponse,
  MediaReadResponse,
  MediaPathParams,
} from "./media.js";
import type { z } from "zod";
import {
  BrandListResponse,
  CompareQuery,
  CompareResponse,
  ModelDetailResponse,
  ModelListQuery,
  ModelListResponse,
  ModelPathParams,
  VariantDetailResponse,
  VariantPathParams,
} from "./catalogue.js";
import {
  AccessPathParams,
  AccessResponse,
  SessionResponse,
} from "./identity.js";
import { SavingsRequest, SavingsResponse } from "./savings.js";
import { ErrorEnvelope } from "./common.js";
import { LiveResponse, ReadinessResponse } from "./health.js";
import {
  AdminListingReportDecision,
  AdminListingReportListResponse,
  AdminListingReportParams,
  AdminListingReportQuery,
  AdminListingReportResponse,
  ListingReportCreate,
  ListingReportResponse,
} from "./listing-reports.js";
import { AdminAuditQuery, AuditEventListResponse } from "./audit.js";

export interface RouteResponse {
  description: string;
  schema: z.ZodType;
}

export interface RouteContract {
  operationId: string;
  method: "get" | "post" | "put" | "patch" | "delete";
  /** Path below the API base `/api/v1`, OpenAPI style (`/things/{id}`). */
  path: string;
  summary: string;
  tag: string;
  /** Validated query string; each property becomes an OpenAPI parameter. */
  query?: z.ZodObject;
  /** Validated path parameters, named as in `path`. */
  params?: z.ZodObject;
  /** Request headers the client must send, keyed by header name. */
  headers?: z.ZodObject;
  /** Validated JSON request body. */
  body?: z.ZodObject | z.ZodUnion;
  sessionAuth?: true;
  responses: Record<
    number,
    RouteResponse | { description: string; mediaType: "image/webp" }
  >;
}

const badRequest: RouteResponse = {
  description: "Invalid parameters (VALIDATION_ERROR).",
  schema: ErrorEnvelope,
};
const notFound: RouteResponse = {
  description: "Not found or not published.",
  schema: ErrorEnvelope,
};

/**
 * Every implemented endpoint. The API's contract test fails if a route is
 * served but missing here, or listed here but not served.
 */
export const routes: RouteContract[] = [
  // Dealers: [operationId, method, path, response, extra statuses, inputs]
  ...(
    [
      ["listMyDealers", "get", "/dealer/me", DealerMembershipListResponse, []],
      [
        "applyAsDealer",
        "post",
        "/dealer/applications",
        DealerMembershipResponse,
        [400, 409],
        { body: DealerApplicationRequest },
      ],
      [
        "acceptDealerInvite",
        "post",
        "/dealer/invites/accept",
        DealerMembershipResponse,
        [400, 404, 409],
        { body: DealerInviteAcceptRequest },
      ],
      [
        "listDealerInventory",
        "get",
        "/dealer/{dealerId}/inventory",
        DealerInventoryResponse,
        [400],
        { params: DealerParams, query: DealerInventoryQuery },
      ],
      [
        "updateDealerListing",
        "post",
        "/dealer/{dealerId}/inventory/{listingId}/status",
        DealerInventoryItemResponse,
        [400, 404, 409],
        { params: DealerListingParams, body: DealerInventoryActionRequest },
      ],
      [
        "listDealerEnquiries",
        "get",
        "/dealer/{dealerId}/enquiries",
        DealerEnquiryListResponse,
        [400],
        { params: DealerParams, query: DealerEnquiryQuery },
      ],
      [
        "updateDealerEnquiry",
        "post",
        "/dealer/{dealerId}/enquiries/{enquiryId}/status",
        DealerEnquiryResponse,
        [400, 404, 409],
        { params: DealerEnquiryParams, body: DealerEnquiryActionRequest },
      ],
      [
        "getDealerTeam",
        "get",
        "/dealer/{dealerId}/team",
        DealerTeamResponse,
        [400],
        { params: DealerParams },
      ],
      [
        "createDealerInvite",
        "post",
        "/dealer/{dealerId}/invites",
        DealerInviteResponse,
        [400, 409],
        { params: DealerParams, body: DealerInviteRequest },
      ],
      [
        "revokeDealerInvite",
        "post",
        "/dealer/{dealerId}/invites/{inviteId}/revoke",
        DealerDoneResponse,
        [400, 404],
        { params: DealerInviteParams },
      ],
      [
        "removeDealerMember",
        "post",
        "/dealer/{dealerId}/members/{memberId}/remove",
        DealerDoneResponse,
        [400, 404, 409],
        { params: DealerMemberParams },
      ],
      [
        "listAdminDealers",
        "get",
        "/admin/dealers",
        AdminDealerListResponse,
        [400],
        { query: AdminDealerQuery },
      ],
      [
        "decideDealer",
        "post",
        "/admin/dealers/{dealerId}/decision",
        AdminDealerResponse,
        [400, 404, 409],
        { params: DealerParams, body: AdminDealerDecisionRequest },
      ],
    ] as [
      string,
      "get" | "post",
      string,
      z.ZodType,
      (400 | 404 | 409)[],
      Pick<RouteContract, "params" | "query" | "body">?,
    ][]
  ).map(
    ([operationId, method, path, schema, extra, inputs]): RouteContract => ({
      operationId,
      method,
      path,
      summary: "Local-only dealer workspace.",
      tag: "dealers",
      sessionAuth: true,
      ...inputs,
      responses: {
        200: { description: "Success.", schema },
        401: { description: "Authentication required.", schema: ErrorEnvelope },
        403: {
          description: "No access to this dealer or action.",
          schema: ErrorEnvelope,
        },
        503: { description: "Database unavailable.", schema: ErrorEnvelope },
        ...Object.fromEntries(
          extra.map((status) => [
            status,
            {
              400: badRequest,
              404: notFound,
              409: {
                description: "The current state does not allow this.",
                schema: ErrorEnvelope,
              },
            }[status],
          ]),
        ),
      },
    }),
  ),
  ...[
    {
      operationId: "getMyProfile",
      method: "get" as const,
      path: "/me/profile",
      schema: MyProfileResponse,
    },
    {
      operationId: "updateMyProfile",
      method: "patch" as const,
      path: "/me/profile",
      body: MyProfileUpdateRequest,
      schema: MyProfileResponse,
    },
    {
      operationId: "listMyConsents",
      method: "get" as const,
      path: "/me/consents",
      schema: ConsentListResponse,
    },
    {
      operationId: "withdrawMyConsent",
      method: "post" as const,
      path: "/me/consents/{id}/withdraw",
      params: ConsentParams,
      schema: ConsentResponse,
    },
    {
      operationId: "exportMyData",
      method: "get" as const,
      path: "/me/export",
      schema: AccountExportResponse,
    },
    {
      operationId: "getMyDeletionRequest",
      method: "get" as const,
      path: "/me/delete-request",
      schema: DeletionRequestResponse,
    },
    {
      operationId: "createMyDeletionRequest",
      method: "post" as const,
      path: "/me/delete-request",
      schema: DeletionRequestResponse,
    },
    {
      operationId: "cancelMyDeletionRequest",
      method: "delete" as const,
      path: "/me/delete-request",
      schema: DeletionRequestResponse,
    },
  ].map(({ schema, ...route }): RouteContract => {
    const responses: Record<number, RouteResponse> = {
      200: { description: "The signed-in person's own data.", schema },
      401: { description: "Authentication required.", schema: ErrorEnvelope },
      403: { description: "No EVONE account.", schema: ErrorEnvelope },
      503: { description: "Database unavailable.", schema: ErrorEnvelope },
    };
    if (route.params) {
      responses[400] = badRequest;
      responses[404] = notFound;
    }
    if ("body" in route) responses[400] = badRequest;
    return {
      ...route,
      summary: "Local-only account privacy.",
      tag: "account",
      sessionAuth: true,
      responses,
    };
  }),
  ...[
    {
      operationId: "listAdminDeletionRequests",
      method: "get" as const,
      path: "/admin/deletion-requests",
      query: AdminDeletionQuery,
      schema: AdminDeletionListResponse,
    },
    {
      operationId: "decideAdminDeletionRequest",
      method: "post" as const,
      path: "/admin/deletion-requests/{id}/status",
      params: AdminDeletionParams,
      body: AdminDeletionDecision,
      schema: AdminDeletionResponse,
    },
  ].map(({ schema, ...route }): RouteContract => {
    const responses: Record<number, RouteResponse> = {
      200: {
        description:
          "Recorded. COMPLETED erases finance request contact details and nothing else.",
        schema,
      },
      400: badRequest,
      401: { description: "Authentication required.", schema: ErrorEnvelope },
      403: { description: "Admin permission required.", schema: ErrorEnvelope },
      503: {
        description: "Database/audit unavailable.",
        schema: ErrorEnvelope,
      },
    };
    if (route.params) {
      responses[404] = notFound;
      responses[409] = {
        description: "The request is no longer in a state that allows this.",
        schema: ErrorEnvelope,
      };
    }
    return {
      ...route,
      summary: "Admin handling of account deletion requests.",
      tag: "account-admin",
      sessionAuth: true,
      responses,
    };
  }),
  ...[
    {
      operationId: "estimateEmi",
      method: "post" as const,
      path: "/calculators/emi",
      body: EmiRequest,
      schema: EmiResponse,
      tag: "finance",
      statuses: [400],
    },
    {
      operationId: "listFinancePartners",
      method: "get" as const,
      path: "/finance/partners",
      query: FinancePartnerQuery,
      schema: FinancePartnerListResponse,
      tag: "finance",
      statuses: [400, 503],
    },
    {
      operationId: "createLoanLead",
      method: "post" as const,
      path: "/finance/leads/loan",
      body: LoanLeadRequest,
      schema: FinanceLeadResponse,
      sessionAuth: true as const,
      tag: "finance",
      statuses: [400, 401, 403, 409, 503],
    },
    {
      operationId: "createInsuranceLead",
      method: "post" as const,
      path: "/finance/leads/insurance",
      body: InsuranceLeadRequest,
      schema: FinanceLeadResponse,
      sessionAuth: true as const,
      tag: "finance",
      statuses: [400, 401, 403, 409, 503],
    },
    {
      operationId: "listMyFinanceLeads",
      method: "get" as const,
      path: "/me/finance-leads",
      schema: FinanceLeadListResponse,
      sessionAuth: true as const,
      tag: "account",
      statuses: [401, 403, 503],
    },
    {
      operationId: "withdrawFinanceConsent",
      method: "post" as const,
      path: "/me/finance-leads/consents/{id}/withdraw",
      params: FinanceConsentParams,
      schema: FinanceLeadListResponse,
      sessionAuth: true as const,
      tag: "account",
      statuses: [400, 401, 403, 404, 503],
    },
    {
      operationId: "listAdminFinanceLeads",
      method: "get" as const,
      path: "/admin/finance-leads",
      query: AdminFinanceLeadQuery,
      schema: AdminFinanceLeadListResponse,
      sessionAuth: true as const,
      tag: "finance",
      statuses: [400, 401, 403, 503],
    },
    {
      operationId: "assignFinanceLead",
      method: "post" as const,
      path: "/admin/finance-leads/{id}/assign",
      params: AdminFinanceLeadParams,
      body: AdminFinanceAssignRequest,
      schema: AdminFinanceLeadResponse,
      sessionAuth: true as const,
      tag: "finance",
      statuses: [400, 401, 403, 404, 409, 503],
    },
  ].map(({ schema, statuses, ...route }): RouteContract => {
    const errors: Record<number, string> = {
      400: "Invalid request.",
      401: "Authentication required.",
      403: "Not permitted for this account.",
      404: "Not found.",
      409: "Partner or assignee not available, or a request is already waiting.",
      503: "Database unavailable.",
    };
    const responses: Record<number, RouteResponse> = {
      200: { description: "Succeeded.", schema },
    };
    for (const status of statuses)
      responses[status] = {
        description: errors[status]!,
        schema: ErrorEnvelope,
      };
    return {
      ...route,
      summary: "EV finance estimate and consented partner requests (flagged).",
      responses,
    };
  }),

  ...[
    { operationId: "getCart", method: "get" as const, path: "/cart" },
    {
      operationId: "setCartItem",
      method: "put" as const,
      path: "/cart/items/{productId}",
      params: CartItemParams,
      body: CartItemRequest,
    },
    {
      operationId: "removeCartItem",
      method: "delete" as const,
      path: "/cart/items/{productId}",
      params: CartItemParams,
    },
  ].map((route): RouteContract => {
    const responses: Record<number, RouteResponse> = {
      200: {
        description: "The cart, priced by the server.",
        schema: CartResponse,
      },
      401: { description: "Authentication required.", schema: ErrorEnvelope },
      403: {
        description: "Active user permission required.",
        schema: ErrorEnvelope,
      },
      503: { description: "Database unavailable.", schema: ErrorEnvelope },
    };
    if (route.params) responses[400] = badRequest;
    if (route.operationId === "setCartItem") {
      responses[404] = notFound;
      responses[409] = {
        description: "The requested quantity is not in stock.",
        schema: ErrorEnvelope,
      };
    }
    return {
      ...route,
      summary: "Local-only signed-in cart.",
      tag: "commerce",
      sessionAuth: true,
      responses,
    };
  }),
  ...[
    {
      operationId: "quoteCheckout",
      tag: "checkout",
      errors: [409],
      method: "post" as const,
      path: "/checkout/quote",
      body: CheckoutQuoteRequest,
      ok: OrderResponse,
    },
    {
      operationId: "payOrder",
      tag: "checkout",
      errors: [404, 409],
      method: "post" as const,
      path: "/checkout/orders/{id}/pay",
      params: OrderParams,
      ok: OrderResponse,
    },
    {
      operationId: "listOrders",
      tag: "checkout",
      errors: [],
      method: "get" as const,
      path: "/orders",
      query: OrderListQuery,
      ok: OrderListResponse,
    },
    {
      operationId: "getOrder",
      tag: "checkout",
      errors: [404],
      method: "get" as const,
      path: "/orders/{id}",
      params: OrderParams,
      ok: OrderResponse,
    },
    {
      operationId: "cancelOrder",
      tag: "checkout",
      errors: [404, 409],
      method: "post" as const,
      path: "/orders/{id}/cancel",
      params: OrderParams,
      ok: OrderResponse,
    },
    {
      operationId: "listAdminOrders",
      tag: "order-admin",
      errors: [],
      method: "get" as const,
      path: "/admin/orders",
      query: AdminOrderListQuery,
      ok: AdminOrderListResponse,
    },
    {
      operationId: "getAdminOrder",
      tag: "order-admin",
      errors: [404],
      method: "get" as const,
      path: "/admin/orders/{id}",
      params: OrderParams,
      ok: AdminOrderDetailResponse,
    },
    {
      operationId: "reconcileAdminOrder",
      tag: "order-admin",
      errors: [404],
      method: "post" as const,
      path: "/admin/orders/{id}/reconcile",
      params: OrderParams,
      ok: AdminOrderResponse,
    },
    {
      operationId: "cancelAdminOrder",
      tag: "order-admin",
      errors: [404, 409],
      method: "post" as const,
      path: "/admin/orders/{id}/cancel",
      params: OrderParams,
      ok: AdminOrderResponse,
    },
    {
      operationId: "requestAdminRefund",
      tag: "order-admin",
      errors: [404, 409],
      method: "post" as const,
      path: "/admin/orders/{id}/refunds",
      params: OrderParams,
      headers: AdminRefundHeaders,
      body: AdminRefundRequest,
      ok: AdminOrderResponse,
    },
    {
      operationId: "resolveOrderReviewFlag",
      tag: "order-admin",
      errors: [404, 409],
      method: "post" as const,
      path: "/admin/orders/{id}/review-flags/{flagId}/resolve",
      params: OrderReviewFlagParams,
      body: OrderReviewResolveRequest,
      ok: AdminOrderResponse,
    },
    {
      operationId: "decideAdminRefund",
      tag: "order-admin",
      errors: [404, 409],
      method: "post" as const,
      path: "/admin/refunds/{id}/decision",
      params: OrderParams,
      body: AdminRefundDecision,
      ok: AdminOrderResponse,
    },
  ].map(({ ok, errors, ...route }): RouteContract => {
    const refusals: number[] = errors;
    const responses: Record<number, RouteResponse> = {
      200: { description: "Priced and recorded by the server.", schema: ok },
      400: badRequest,
      401: { description: "Authentication required.", schema: ErrorEnvelope },
      403: { description: "Permission required.", schema: ErrorEnvelope },
      503: {
        description: "Database or payment provider unavailable.",
        schema: ErrorEnvelope,
      },
    };
    if (refusals.includes(404)) responses[404] = notFound;
    if (refusals.includes(409))
      responses[409] = {
        description: "The cart or order no longer allows this.",
        schema: ErrorEnvelope,
      };
    return {
      ...route,
      summary: "Checkout and orders. Off unless CHECKOUT_ENABLED.",
      sessionAuth: true,
      responses,
    };
  }),
  {
    operationId: "receivePaymentWebhook",
    method: "post",
    path: "/payments/webhook",
    summary:
      "Razorpay webhook. Authenticated by the X-Razorpay-Signature HMAC of the raw body.",
    tag: "payments",
    responses: {
      200: {
        description: "Recorded, including duplicates and ignored events.",
        schema: PaymentWebhookResponse,
      },
      400: badRequest,
      503: {
        description: "Not recorded; deliver again.",
        schema: ErrorEnvelope,
      },
    },
  },
  {
    operationId: "getPublicProduct",
    method: "get",
    path: "/products/{slug}",
    summary:
      "Active accessory with a compatibility verdict for one published vehicle variant.",
    tag: "marketplace",
    params: PublicProductPathParams,
    query: PublicProductDetailQuery,
    responses: {
      200: {
        description: "Accessory detail.",
        schema: PublicProductDetailResponse,
      },
      400: badRequest,
      404: notFound,
    },
  },
  {
    operationId: "getPublicProductPhoto",
    method: "get",
    path: "/products/{slug}/photos/{photoId}",
    summary: "Sanitized WebP for an active accessory's photo.",
    tag: "marketplace",
    params: PublicProductPhotoParams,
    responses: {
      200: { description: "Sanitized photo.", mediaType: "image/webp" },
      400: badRequest,
      404: notFound,
      503: {
        description: "Photo storage unavailable.",
        schema: ErrorEnvelope,
      },
    },
  },
  {
    operationId: "listPublicProducts",
    method: "get",
    path: "/products",
    summary:
      "Active accessories, optionally filtered by category and vehicle; demo rows hidden in production.",
    tag: "marketplace",
    query: PublicProductListQuery,
    responses: {
      200: {
        description: "Active accessories with filter options.",
        schema: PublicProductListResponse,
      },
      400: badRequest,
    },
  },
  {
    operationId: "listArticles",
    method: "get",
    path: "/articles",
    summary:
      "Published articles, newest first; demo rows hidden in production.",
    tag: "editorial",
    query: PublicArticleListQuery,
    responses: {
      200: {
        description: "Published articles.",
        schema: PublicArticleListResponse,
      },
      400: badRequest,
    },
  },
  {
    operationId: "getArticle",
    method: "get",
    path: "/articles/{slug}",
    summary: "One published article with its citations.",
    tag: "editorial",
    params: PublicArticlePathParams,
    responses: {
      200: {
        description: "Published article.",
        schema: PublicArticleResponse,
      },
      400: badRequest,
      404: notFound,
    },
  },
  {
    operationId: "listPublicListings",
    method: "get",
    path: "/listings",
    summary:
      "Filtered, cursor-paginated published used EV listings; demo rows hidden in production.",
    tag: "marketplace",
    query: PublicListingListQuery,
    responses: {
      200: {
        description: "Published used EV listings.",
        schema: PublicListingListResponse,
      },
      400: badRequest,
    },
  },
  {
    operationId: "getPublicListing",
    method: "get",
    path: "/used-evs/{slug}",
    summary:
      "Published used EV listing detail with canonical specs and reviewed sources.",
    tag: "marketplace",
    params: PublicListingPathParams,
    responses: {
      200: {
        description: "Published used EV listing detail.",
        schema: PublicListingDetailResponse,
      },
      400: badRequest,
      404: notFound,
    },
  },
  {
    operationId: "getPublicSellerProfile",
    method: "get",
    path: "/sellers/{id}",
    summary: "Publicly visible listings of an individual seller.",
    tag: "marketplace",
    params: PublicProfileParams,
    responses: {
      200: {
        description: "Seller profile.",
        schema: PublicSellerProfileResponse,
      },
      400: badRequest,
      404: notFound,
    },
  },
  {
    operationId: "getPublicDealerProfile",
    method: "get",
    path: "/dealers/{id}",
    summary: "Approved dealer profile with its current verification scope.",
    tag: "marketplace",
    params: PublicProfileParams,
    responses: {
      200: {
        description: "Dealer profile.",
        schema: PublicDealerProfileResponse,
      },
      400: badRequest,
      404: notFound,
    },
  },
  {
    operationId: "getPublicListingPreview",
    method: "get",
    path: "/used-evs/{slug}/photos/{photoId}",
    summary:
      "Sanitized WebP for a publicly visible published listing; demo-only and opt-in with local storage.",
    tag: "marketplace",
    params: PublicListingPreviewParams,
    responses: {
      200: {
        description: "Sanitized listing preview.",
        mediaType: "image/webp",
      },
      400: badRequest,
      404: notFound,
      503: {
        description: "Preview storage unavailable.",
        schema: ErrorEnvelope,
      },
    },
  },
  ...[
    {
      operationId: "listOwnListings",
      method: "get" as const,
      path: "/seller/listings",
      query: SellerListQuery,
      schema: SellerListingListResponse,
    },
    {
      operationId: "createListingDraft",
      method: "post" as const,
      path: "/listings",
      body: ListingCreateRequest,
      schema: SellerListingResponse,
    },
    {
      operationId: "getOwnListing",
      method: "get" as const,
      path: "/listings/{id}",
      params: ListingParams,
      schema: SellerListingResponse,
    },
    {
      operationId: "saveListingDraft",
      method: "patch" as const,
      path: "/listings/{id}",
      params: ListingParams,
      body: ListingSaveRequest,
      schema: SellerListingResponse,
    },
    {
      operationId: "submitListingDraft",
      method: "post" as const,
      path: "/listings/{id}/submit",
      params: ListingParams,
      body: ListingSubmitRequest,
      schema: SellerListingResponse,
    },
    {
      operationId: "changeListingStatus",
      method: "post" as const,
      path: "/listings/{id}/status",
      params: ListingParams,
      body: ListingStatusRequest,
      schema: SellerListingResponse,
    },
    {
      operationId: "attachListingPhoto",
      method: "post" as const,
      path: "/listings/{id}/media",
      params: ListingParams,
      body: ListingAttachRequest,
      schema: SellerListingResponse,
    },
    {
      operationId: "editListingPhoto",
      method: "patch" as const,
      path: "/listings/{id}/media/{photoId}",
      params: ListingPhotoParams,
      body: ListingPhotoEditRequest,
      schema: SellerListingResponse,
    },
    {
      operationId: "removeListingPhoto",
      method: "delete" as const,
      path: "/listings/{id}/media/{photoId}",
      params: ListingPhotoParams,
      body: ListingPhotoDeleteRequest,
      schema: SellerListingResponse,
    },
  ].map(({ schema, ...route }): RouteContract => {
    const responses: Record<number, RouteResponse> = {
      200: { description: "Private seller operation succeeded.", schema },
      400: badRequest,
      401: { description: "Authentication required.", schema: ErrorEnvelope },
      403: {
        description: "Active individual seller permission required.",
        schema: ErrorEnvelope,
      },
      503: {
        description: "Database/audit unavailable.",
        schema: ErrorEnvelope,
      },
    };
    if (route.params) responses[404] = notFound;
    if (route.params && route.body)
      responses[409] = {
        description: "Stale revision, frozen state or reference conflict.",
        schema: ErrorEnvelope,
      };
    return {
      ...route,
      summary:
        "Local-only owner listing draft workflow; no public listing reads.",
      tag: "seller-listings",
      sessionAuth: true,
      responses,
    };
  }),

  ...[
    {
      operationId: "listListingReviewQueue",
      method: "get" as const,
      path: "/admin/listings",
      query: ModerationListingQuery,
      schema: ModerationListingListResponse,
    },
    {
      operationId: "getListingForReview",
      method: "get" as const,
      path: "/admin/listings/{id}",
      params: ListingParams,
      schema: ModerationListingResponse,
    },
    {
      operationId: "approveListing",
      method: "post" as const,
      path: "/admin/listings/{id}/approve",
      params: ListingParams,
      body: ListingApproveRequest,
      schema: ModerationListingResponse,
    },
    {
      operationId: "rejectListing",
      method: "post" as const,
      path: "/admin/listings/{id}/reject",
      params: ListingParams,
      body: ListingRejectRequest,
      schema: ModerationListingResponse,
    },
    {
      operationId: "takeDownListing",
      method: "post" as const,
      path: "/admin/listings/{id}/take-down",
      params: ListingParams,
      body: ListingTakeDownRequest,
      schema: ModerationListingResponse,
    },
  ].map(({ schema, ...route }): RouteContract => {
    const responses: Record<number, RouteResponse> = {
      200: { description: "Local moderation operation succeeded.", schema },
      400: badRequest,
      401: { description: "Authentication required.", schema: ErrorEnvelope },
      403: {
        description: "Active moderator or admin permission required.",
        schema: ErrorEnvelope,
      },
      503: {
        description: "Database/audit unavailable.",
        schema: ErrorEnvelope,
      },
    };
    if (route.params) responses[404] = notFound;
    if (route.params && route.body)
      responses[409] = {
        description: "Stale revision or already reviewed.",
        schema: ErrorEnvelope,
      };
    return {
      ...route,
      summary: "Local-only listing moderation workflow.",
      tag: "listing-moderation",
      sessionAuth: true,
      responses,
    };
  }),

  ...[
    {
      operationId: "listVerifications",
      method: "get" as const,
      path: "/admin/verifications",
      query: VerificationListQuery,
      schema: VerificationRecordListResponse,
    },
    {
      operationId: "submitVerification",
      method: "post" as const,
      path: "/admin/verifications",
      body: VerificationSubmitRequest,
      schema: VerificationRecordResponse,
      missing: true,
      conflict: true,
    },
    {
      operationId: "approveVerification",
      method: "post" as const,
      path: "/admin/verifications/{id}/approve",
      params: VerificationParams,
      schema: VerificationRecordResponse,
      missing: true,
      conflict: true,
    },
    {
      operationId: "revokeVerification",
      method: "post" as const,
      path: "/admin/verifications/{id}/revoke",
      params: VerificationParams,
      schema: VerificationRecordResponse,
      missing: true,
      conflict: true,
    },
    {
      operationId: "getVerificationListing",
      method: "get" as const,
      path: "/admin/verification-listings/{slug}",
      params: PublicListingPathParams,
      schema: VerificationListingFactsResponse,
      missing: true,
    },
    {
      operationId: "listInspectionPartners",
      method: "get" as const,
      path: "/admin/inspection-partners",
      schema: InspectionPartnerListResponse,
    },
    {
      operationId: "registerInspectionPartner",
      method: "post" as const,
      path: "/admin/inspection-partners",
      body: InspectionPartnerCreateRequest,
      schema: InspectionPartnerResponse,
    },
    {
      operationId: "setInspectionPartnerStatus",
      method: "post" as const,
      path: "/admin/inspection-partners/{id}/status",
      params: VerificationParams,
      body: InspectionPartnerStatusRequest,
      schema: InspectionPartnerResponse,
      missing: true,
      conflict: true,
    },
  ].map(({ schema, missing, conflict, ...route }): RouteContract => {
    const responses: Record<number, RouteResponse> = {
      200: { description: "Verification operation succeeded.", schema },
      401: { description: "Authentication required.", schema: ErrorEnvelope },
      403: {
        description: "Required moderator or admin permission is missing.",
        schema: ErrorEnvelope,
      },
      503: {
        description: "Database/audit unavailable.",
        schema: ErrorEnvelope,
      },
    };
    if (route.query || route.params || route.body) responses[400] = badRequest;
    if (missing) responses[404] = notFound;
    if (conflict)
      responses[409] = {
        description: "The record, partner or listing does not allow this.",
        schema: ErrorEnvelope,
      };
    return {
      ...route,
      summary: "Local-only badge evidence workflow.",
      tag: "verification-admin",
      sessionAuth: true,
      responses,
    };
  }),

  ...[
    {
      operationId: "listAdminProducts",
      method: "get" as const,
      path: "/admin/products",
      query: ProductListQuery,
      schema: AdminProductListResponse,
    },
    {
      operationId: "createAdminProduct",
      method: "post" as const,
      path: "/admin/products",
      body: ProductCreateRequest,
      schema: AdminProductResponse,
    },
    {
      operationId: "getAdminProduct",
      method: "get" as const,
      path: "/admin/products/{id}",
      params: ProductParams,
      schema: AdminProductResponse,
    },
    {
      operationId: "changeAdminProduct",
      method: "post" as const,
      path: "/admin/products/{id}",
      params: ProductParams,
      body: ProductChangeRequest,
      schema: AdminProductResponse,
    },
    {
      operationId: "searchProductVariants",
      method: "get" as const,
      path: "/admin/product-variants",
      query: ProductVariantQuery,
      schema: ProductVariantListResponse,
    },
    {
      operationId: "createProductCategory",
      method: "post" as const,
      path: "/admin/product-categories",
      body: ProductCategoryCreateRequest,
      schema: ProductCategoryResponse,
    },
  ].map(({ schema, ...route }): RouteContract => {
    const responses: Record<number, RouteResponse> = {
      200: { description: "Local product administration succeeded.", schema },
      400: badRequest,
      401: { description: "Authentication required.", schema: ErrorEnvelope },
      403: {
        description: "Active admin permission required.",
        schema: ErrorEnvelope,
      },
      503: {
        description: "Database/audit unavailable.",
        schema: ErrorEnvelope,
      },
    };
    if (route.params) responses[404] = notFound;
    if (route.body)
      responses[409] = {
        description: "Stale copy, duplicate value or missing reference.",
        schema: ErrorEnvelope,
      };
    return {
      ...route,
      summary: "Local-only product catalogue and inventory administration.",
      tag: "product-admin",
      sessionAuth: true,
      responses,
    };
  }),

  {
    operationId: "createEnquiry",
    method: "post",
    path: "/listings/{id}/enquiries",
    params: EnquiryParams,
    body: EnquiryCreateRequest,
    summary: "Local-only: send a consented enquiry to a listing's seller.",
    tag: "enquiries",
    sessionAuth: true,
    responses: {
      200: { description: "Enquiry stored.", schema: EnquiryResponse },
      400: badRequest,
      401: { description: "Authentication required.", schema: ErrorEnvelope },
      403: {
        description: "Active buyer permission required.",
        schema: ErrorEnvelope,
      },
      404: notFound,
      409: {
        description: "Own listing, or an open enquiry already exists.",
        schema: ErrorEnvelope,
      },
      429: {
        description: "Daily enquiry limit reached.",
        schema: ErrorEnvelope,
      },
      503: { description: "Database unavailable.", schema: ErrorEnvelope },
    },
  },
  {
    operationId: "listMyEnquiries",
    method: "get",
    path: "/me/enquiries",
    summary: "Local-only: the signed-in buyer's latest enquiries and statuses.",
    tag: "enquiries",
    sessionAuth: true,
    responses: {
      200: {
        description: "Up to 50 newest enquiries, without contact details.",
        schema: BuyerEnquiryListResponse,
      },
      401: { description: "Authentication required.", schema: ErrorEnvelope },
      403: {
        description: "Active buyer permission required.",
        schema: ErrorEnvelope,
      },
      503: { description: "Database unavailable.", schema: ErrorEnvelope },
    },
  },

  ...[
    {
      operationId: "listSellerEnquiries",
      method: "get" as const,
      path: "/seller/enquiries",
      schema: SellerEnquiryListResponse,
    },
    {
      operationId: "updateSellerEnquiry",
      method: "post" as const,
      path: "/seller/enquiries/{id}/status",
      params: EnquiryParams,
      body: SellerEnquiryActionRequest,
      schema: EnquiryResponse,
    },
    {
      operationId: "listFavourites",
      method: "get" as const,
      path: "/me/favourites",
      schema: FavouriteListResponse,
    },
    {
      operationId: "addFavourite",
      method: "post" as const,
      path: "/me/favourites",
      body: FavouriteRequest,
      schema: FavouriteStateResponse,
    },
    {
      operationId: "removeFavourite",
      method: "delete" as const,
      path: "/me/favourites/{id}",
      params: FavouriteParams,
      schema: FavouriteStateResponse,
    },
  ].map(({ schema, ...route }): RouteContract => {
    const responses: Record<number, RouteResponse> = {
      200: { description: "Operation succeeded.", schema },
      401: { description: "Authentication required.", schema: ErrorEnvelope },
      403: {
        description: "Active user permission required.",
        schema: ErrorEnvelope,
      },
      503: { description: "Database unavailable.", schema: ErrorEnvelope },
    };
    if (route.params || route.body) responses[400] = badRequest;
    if (
      route.operationId === "updateSellerEnquiry" ||
      route.operationId === "addFavourite"
    )
      responses[404] = notFound;
    if (route.operationId === "updateSellerEnquiry")
      responses[409] = {
        description: "Not allowed from the enquiry's current status.",
        schema: ErrorEnvelope,
      };
    return {
      ...route,
      summary: "Local-only seller inbox and saved listings.",
      tag: "enquiries",
      sessionAuth: true,
      responses,
    };
  }),

  ...[
    {
      operationId: "listCatalogueDrafts",
      method: "get" as const,
      path: "/admin/catalogue/drafts",
      query: CatalogueDraftQuery,
      schema: CatalogueDraftListResponse,
    },
    {
      operationId: "createCatalogueDraft",
      method: "post" as const,
      path: "/admin/catalogue/drafts",
      body: CatalogueDraftCreate,
      schema: CatalogueDraftResponse,
    },
    {
      operationId: "getCatalogueDraft",
      method: "get" as const,
      path: "/admin/catalogue/drafts/{id}",
      params: CatalogueDraftParams,
      schema: CatalogueDraftResponse,
    },
    {
      operationId: "saveCatalogueDraft",
      method: "patch" as const,
      path: "/admin/catalogue/drafts/{id}",
      params: CatalogueDraftParams,
      body: CatalogueDraftSave,
      schema: CatalogueDraftResponse,
    },
    {
      operationId: "submitCatalogueDraft",
      method: "post" as const,
      path: "/admin/catalogue/drafts/{id}/submit",
      params: CatalogueDraftParams,
      body: CatalogueDraftSubmit,
      schema: CatalogueDraftResponse,
    },
    {
      operationId: "reviewCatalogueDraft",
      method: "post" as const,
      path: "/admin/catalogue/drafts/{id}/review",
      params: CatalogueDraftParams,
      body: CatalogueDraftReview,
      schema: CatalogueDraftResponse,
    },
  ].map(({ schema, ...route }): RouteContract => {
    const responses: Record<number, RouteResponse> = {
      200: { description: "Local catalogue operation succeeded.", schema },
      400: badRequest,
      401: { description: "Authentication required.", schema: ErrorEnvelope },
      403: {
        description: "Catalogue role or separate admin review required.",
        schema: ErrorEnvelope,
      },
      503: {
        description: "Database/audit unavailable.",
        schema: ErrorEnvelope,
      },
    };
    // Creating a correction or archive request names a published record too.
    const targeted =
      route.params || route.operationId === "createCatalogueDraft";
    if (targeted) responses[404] = notFound;
    if (route.body && targeted)
      responses[409] = {
        description: "Revision, state, slug or published-record conflict.",
        schema: ErrorEnvelope,
      };
    return {
      ...route,
      summary: "Local-only catalogue draft/review workflow.",
      tag: "catalogue-editor",
      sessionAuth: true,
      responses,
    };
  }),

  ...[
    {
      operationId: "listAdminArticles",
      method: "get" as const,
      path: "/admin/articles",
      query: ArticleAdminQuery,
      schema: ArticleAdminListResponse,
    },
    {
      operationId: "createArticle",
      method: "post" as const,
      path: "/admin/articles",
      body: ArticleCreate,
      schema: ArticleResponse,
    },
    {
      operationId: "getAdminArticle",
      method: "get" as const,
      path: "/admin/articles/{id}",
      params: ArticleParams,
      schema: ArticleResponse,
    },
    {
      operationId: "saveArticle",
      method: "patch" as const,
      path: "/admin/articles/{id}",
      params: ArticleParams,
      body: ArticleSave,
      schema: ArticleResponse,
    },
    {
      operationId: "submitArticle",
      method: "post" as const,
      path: "/admin/articles/{id}/submit",
      params: ArticleParams,
      body: ArticleSubmitRequest,
      schema: ArticleResponse,
    },
    {
      operationId: "reviewArticle",
      method: "post" as const,
      path: "/admin/articles/{id}/review",
      params: ArticleParams,
      body: ArticleReview,
      schema: ArticleResponse,
    },
    {
      operationId: "unpublishArticle",
      method: "post" as const,
      path: "/admin/articles/{id}/unpublish",
      params: ArticleParams,
      body: ArticleUnpublish,
      schema: ArticleResponse,
    },
    {
      operationId: "discardArticleCorrection",
      method: "post" as const,
      path: "/admin/articles/{id}/discard-correction",
      params: ArticleParams,
      body: ArticleSubmit,
      schema: ArticleResponse,
    },
  ].map(({ schema, ...route }): RouteContract => {
    const responses: Record<number, RouteResponse> = {
      200: { description: "Local editorial operation succeeded.", schema },
      401: { description: "Authentication required.", schema: ErrorEnvelope },
      403: {
        description: "Editorial role or separate admin review required.",
        schema: ErrorEnvelope,
      },
      503: {
        description: "Database/audit unavailable.",
        schema: ErrorEnvelope,
      },
    };
    if (route.query || route.params || route.body) responses[400] = badRequest;
    if (route.params) responses[404] = notFound;
    if (route.body)
      responses[409] = {
        description: "Revision, state or slug conflict.",
        schema: ErrorEnvelope,
      };
    return {
      ...route,
      summary: "Local-only article draft/review/publish workflow.",
      tag: "editorial",
      sessionAuth: true,
      responses,
    };
  }),

  ...[
    {
      operationId: "presignMediaUpload",
      method: "post" as const,
      path: "/media/presign",
      body: MediaUploadRequest,
      schema: MediaUploadResponse,
    },
    {
      operationId: "completeMediaUpload",
      method: "post" as const,
      path: "/media/{id}/complete",
      body: MediaCompleteRequest,
      params: MediaPathParams,
      schema: MediaCompleteResponse,
    },
    {
      operationId: "getMediaReadUrl",
      method: "get" as const,
      path: "/media/{id}/read-url",
      params: MediaPathParams,
      schema: MediaReadResponse,
    },
  ].map(({ schema, ...route }): RouteContract => {
    const responses: Record<number, RouteResponse> = {
      200: { description: "Private media operation succeeded.", schema },
      400: badRequest,
      401: { description: "Authentication required.", schema: ErrorEnvelope },
      403: {
        description: "Active personal upload grant required.",
        schema: ErrorEnvelope,
      },
      503: {
        description: "Media disabled or dependency unavailable.",
        schema: ErrorEnvelope,
      },
    };
    if (route.params) responses[404] = notFound;
    return {
      ...route,
      tag: "media",
      summary: "Local-only private media; production disabled.",
      sessionAuth: true,
      responses,
    };
  }),

  {
    operationId: "checkResourceAccess",
    method: "get",
    path: "/auth/access/{scope}/{scopeId}",
    tag: "identity",
    summary:
      "Local-only scoped authorization probe; no business permissions are granted.",
    params: AccessPathParams,
    sessionAuth: true,
    responses: {
      200: {
        description: "Authorized for this exact scope.",
        schema: AccessResponse,
      },
      400: badRequest,
      401: {
        description: "Missing or invalid authentication.",
        schema: ErrorEnvelope,
      },
      403: {
        description:
          "Unknown/suspended actor, missing grant or scope mismatch.",
        schema: ErrorEnvelope,
      },
    },
  },
  {
    operationId: "getAuthSession",
    method: "get",
    path: "/auth/session",
    tag: "identity",
    summary:
      "Local-only authenticated session probe; production auth remains disabled.",
    sessionAuth: true,
    responses: {
      200: {
        description:
          "EVONE session verified; no profile or permissions granted.",
        schema: SessionResponse,
      },
      401: {
        description:
          "Authentication disabled or the EVONE session is missing, invalid or expired.",
        schema: ErrorEnvelope,
      },
    },
  },
  {
    operationId: "calculateEvSavings",
    method: "post",
    path: "/calculators/ev-savings",
    summary:
      "Energy-only savings estimate, exact arithmetic with final paise rounding.",
    tag: "calculators",
    body: SavingsRequest,
    responses: {
      200: {
        description: "Costs, savings and optional simple payback estimate.",
        schema: SavingsResponse,
      },
      400: badRequest,
    },
  },
  {
    operationId: "getLiveness",
    method: "get",
    path: "/health/live",
    summary:
      "Liveness probe. The process answers; no dependencies are checked.",
    tag: "health",
    responses: {
      200: { description: "Process is alive.", schema: LiveResponse },
    },
  },
  {
    operationId: "getReadiness",
    method: "get",
    path: "/health/ready",
    summary:
      "Readiness probe. 200 only when every dependency is up and the API is not shutting down.",
    tag: "health",
    responses: {
      200: {
        description: "Ready to serve traffic.",
        schema: ReadinessResponse,
      },
      503: {
        description: "A dependency is down or shutdown has begun.",
        schema: ReadinessResponse,
      },
    },
  },
  {
    operationId: "listBrands",
    method: "get",
    path: "/brands",
    summary:
      "Published brands that have at least one published model, with their vehicle types.",
    tag: "catalogue",
    responses: {
      200: {
        description: "Brands ordered by name.",
        schema: BrandListResponse,
      },
    },
  },
  {
    operationId: "listModels",
    method: "get",
    path: "/models",
    summary: "Published models, ordered by name then id, cursor-paginated.",
    tag: "catalogue",
    query: ModelListQuery,
    responses: {
      200: { description: "A page of models.", schema: ModelListResponse },
      400: badRequest,
    },
  },
  {
    operationId: "getModel",
    method: "get",
    path: "/brands/{brandSlug}/models/{modelSlug}",
    summary:
      "A published model with its published variants. Model slugs are unique per brand.",
    tag: "catalogue",
    params: ModelPathParams,
    responses: {
      200: { description: "Model with variants.", schema: ModelDetailResponse },
      404: notFound,
    },
  },
  {
    operationId: "getVariant",
    method: "get",
    path: "/variants/{id}",
    summary:
      "A published variant's specs with the reviewed source behind each stated value.",
    tag: "catalogue",
    params: VariantPathParams,
    responses: {
      200: {
        description: "Variant with provenance.",
        schema: VariantDetailResponse,
      },
      400: badRequest,
      404: notFound,
    },
  },
  {
    operationId: "compareVariants",
    method: "get",
    path: "/compare",
    summary:
      "2–3 published variants with specs and reviewed sources, in the requested order. 404 if any is not published.",
    tag: "catalogue",
    query: CompareQuery,
    responses: {
      200: {
        description: "Variants in requested order.",
        schema: CompareResponse,
      },
      400: badRequest,
      404: notFound,
    },
  },
  // Charging (EV-051..054). Served only while CHARGING_ENABLED is true.
  ...chargingRoutes(),
  ...listingReportRoutes(),
  {
    operationId: "listAuditEvents",
    method: "get",
    path: "/admin/audit-events",
    summary: "Read-only audit log, newest first, for admins.",
    tag: "audit",
    sessionAuth: true,
    query: AdminAuditQuery,
    responses: {
      200: { description: "Audit events.", schema: AuditEventListResponse },
      400: badRequest,
      401: { description: "Authentication required.", schema: ErrorEnvelope },
      403: { description: "Admin permission required.", schema: ErrorEnvelope },
      503: {
        description: "Database/audit unavailable.",
        schema: ErrorEnvelope,
      },
    },
  },
];

function listingReportRoutes(): RouteContract[] {
  const error = (description: string) => ({
    description,
    schema: ErrorEnvelope,
  });
  const signedIn = {
    400: badRequest,
    401: error("Authentication required."),
    403: error("Permission required."),
    503: error("Database/audit unavailable."),
  };
  return [
    {
      operationId: "reportListing",
      method: "post",
      path: "/listings/{id}/reports",
      summary: "Report a published listing to EVONE staff.",
      tag: "listing-reports",
      sessionAuth: true,
      params: ListingParams,
      body: ListingReportCreate,
      responses: {
        ...signedIn,
        200: { description: "Report stored.", schema: ListingReportResponse },
        404: notFound,
        409: error("You already have an open report for this listing."),
      },
    },
    {
      operationId: "listAdminListingReports",
      method: "get",
      path: "/admin/listing-reports",
      summary: "Listing reports, for admins and moderators.",
      tag: "listing-reports",
      sessionAuth: true,
      query: AdminListingReportQuery,
      responses: {
        ...signedIn,
        200: {
          description: "Reports.",
          schema: AdminListingReportListResponse,
        },
      },
    },
    {
      operationId: "decideAdminListingReport",
      method: "post",
      path: "/admin/listing-reports/{id}/status",
      summary: "Resolve or dismiss a listing report.",
      tag: "listing-reports",
      sessionAuth: true,
      params: AdminListingReportParams,
      body: AdminListingReportDecision,
      responses: {
        ...signedIn,
        200: { description: "Recorded.", schema: AdminListingReportResponse },
        404: notFound,
        409: error("The report was already closed."),
      },
    },
  ];
}

function chargingRoutes(): RouteContract[] {
  const error = (description: string) => ({
    description,
    schema: ErrorEnvelope,
  });
  const unavailable = error("Charging data or database unavailable.");
  const signedIn = {
    400: badRequest,
    401: error("Authentication required."),
    403: error("Permission required."),
    503: unavailable,
  };
  return [
    {
      operationId: "listChargingStations",
      method: "get",
      path: "/charging/stations",
      summary: "Charging stations with their source and update time.",
      tag: "charging",
      query: ChargerListQuery,
      responses: {
        200: { description: "Stations.", schema: ChargerListResponse },
        400: badRequest,
        503: unavailable,
      },
    },
    {
      operationId: "getChargingStation",
      method: "get",
      path: "/charging/stations/{id}",
      summary: "One charging station.",
      tag: "charging",
      params: ChargerStationParams,
      responses: {
        200: { description: "Station.", schema: ChargerStationResponse },
        400: badRequest,
        404: notFound,
        503: unavailable,
      },
    },
    {
      operationId: "reportChargingStation",
      method: "post",
      path: "/charging/stations/{id}/reports",
      summary: "Report an error in a station's details.",
      tag: "charging",
      sessionAuth: true,
      params: ChargerStationParams,
      body: ChargerReportCreate,
      responses: {
        ...signedIn,
        200: { description: "Report stored.", schema: ChargerReportResponse },
        404: notFound,
        409: error("You already have an open report for this station."),
      },
    },
    {
      operationId: "listAdminChargerReports",
      method: "get",
      path: "/admin/charger-reports",
      summary: "Station error reports, for admins and moderators.",
      tag: "charging",
      sessionAuth: true,
      query: AdminChargerReportQuery,
      responses: {
        ...signedIn,
        200: {
          description: "Reports.",
          schema: AdminChargerReportListResponse,
        },
      },
    },
    {
      operationId: "decideAdminChargerReport",
      method: "post",
      path: "/admin/charger-reports/{id}/status",
      summary: "Resolve or dismiss a station error report.",
      tag: "charging",
      sessionAuth: true,
      params: AdminChargerReportParams,
      body: AdminChargerReportDecision,
      responses: {
        ...signedIn,
        200: { description: "Recorded.", schema: AdminChargerReportResponse },
        404: notFound,
        409: error("The report was already closed."),
      },
    },
  ];
}

/** Shared by every route: unknown paths and unexpected failures. */
export const defaultErrorResponse: RouteResponse = {
  description: "Error in the contract error envelope.",
  schema: ErrorEnvelope,
};

// Operations counted by the API's RateLimit guard (apps/api/src/common/rate-limit.ts).
const rateLimited = new Set([
  "acceptDealerInvite",
  "addFavourite",
  "applyAsDealer",
  "approveListing",
  "approveVerification",
  "assignFinanceLead",
  "attachListingPhoto",
  "cancelAdminOrder",
  "cancelMyDeletionRequest",
  "cancelOrder",
  "changeAdminProduct",
  "changeListingStatus",
  "checkResourceAccess",
  "completeMediaUpload",
  "createAdminProduct",
  "createArticle",
  "createCatalogueDraft",
  "createDealerInvite",
  "createEnquiry",
  "createInsuranceLead",
  "createListingDraft",
  "createLoanLead",
  "createMyDeletionRequest",
  "updateMyProfile",
  "createProductCategory",
  "decideAdminChargerReport",
  "decideAdminDeletionRequest",
  "decideAdminListingReport",
  "decideAdminRefund",
  "decideDealer",
  "discardArticleCorrection",
  "editListingPhoto",
  "estimateEmi",
  "exportMyData",
  "getAdminArticle",
  "getAdminOrder",
  "getAdminProduct",
  "getCatalogueDraft",
  "getChargingStation",
  "getDealerTeam",
  "getListingForReview",
  "getMediaReadUrl",
  "getOwnListing",
  "getVerificationListing",
  "listAdminArticles",
  "listAdminChargerReports",
  "listAdminDealers",
  "listAdminDeletionRequests",
  "listAdminFinanceLeads",
  "listAdminListingReports",
  "listAdminOrders",
  "listAdminProducts",
  "listAuditEvents",
  "listCatalogueDrafts",
  "listChargingStations",
  "listDealerEnquiries",
  "listDealerInventory",
  "listFinancePartners",
  "listInspectionPartners",
  "listListingReviewQueue",
  "listMyDealers",
  "listOwnListings",
  "listVerifications",
  "payOrder",
  "presignMediaUpload",
  "quoteCheckout",
  "reconcileAdminOrder",
  "registerInspectionPartner",
  "rejectListing",
  "removeCartItem",
  "removeDealerMember",
  "removeFavourite",
  "removeListingPhoto",
  "reportChargingStation",
  "reportListing",
  "requestAdminRefund",
  "resolveOrderReviewFlag",
  "reviewArticle",
  "reviewCatalogueDraft",
  "revokeDealerInvite",
  "revokeVerification",
  "saveArticle",
  "saveCatalogueDraft",
  "saveListingDraft",
  "searchProductVariants",
  "setCartItem",
  "setInspectionPartnerStatus",
  "submitArticle",
  "submitCatalogueDraft",
  "submitListingDraft",
  "submitVerification",
  "takeDownListing",
  "unpublishArticle",
  "updateDealerEnquiry",
  "updateDealerListing",
  "updateSellerEnquiry",
  "withdrawFinanceConsent",
  "withdrawMyConsent",
]);
for (const route of routes)
  if (rateLimited.has(route.operationId))
    route.responses[429] = {
      description:
        route.operationId === "createEnquiry"
          ? "Too many requests (see Retry-After), or daily enquiry limit reached."
          : "Too many requests. Retry-After gives the wait in seconds.",
      schema: ErrorEnvelope,
    };
