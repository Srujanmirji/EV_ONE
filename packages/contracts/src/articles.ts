import { z } from "zod";
import { component } from "./registry.js";
import { dataEnvelope } from "./common.js";

/*
 * EV-055/056 editorial articles. Every text field is plain text: it is stored
 * as typed and rendered as text, never as HTML or markdown.
 * Limits keep one document inside the API and gateway JSON body limits.
 */
const line = (max: number) => z.string().trim().min(1).max(max);
const httpsUrl = z
  .url({ protocol: /^https$/ })
  .max(1000)
  .refine((value) => {
    try {
      const url = new URL(value);
      return !url.username && !url.password;
    } catch {
      return false;
    }
  });
// PostgreSQL text cannot hold NUL.
const noNul = (value: string) => !value.includes("\u0000");
const correctionNote = z.string().trim().min(1).max(500).refine(noNul);
const slug = z
  .string()
  .max(120)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);

/** NEWS-02: reporting is labelled apart from opinion and reviews. */
export const ArticleCategory = component(
  "ArticleCategory",
  z.enum(["NEWS", "GUIDE", "OPINION", "REVIEW"]),
);
export type ArticleCategory = z.infer<typeof ArticleCategory>;

export const ArticleCitation = component(
  "ArticleCitation",
  z.strictObject({
    title: line(200),
    publisher: line(120),
    url: httpsUrl,
    checkedAt: z.iso.date(),
  }),
);
export type ArticleCitation = z.infer<typeof ArticleCitation>;

export const ArticleDocument = component(
  "ArticleDocument",
  z.strictObject({
    slug,
    title: line(160),
    summary: line(320),
    category: ArticleCategory,
    byline: line(120),
    body: line(20000),
    /** Drafts may have none; submission and publication need at least one. */
    citations: z.array(ArticleCitation).max(15),
  }),
);
export type ArticleDocument = z.infer<typeof ArticleDocument>;

const version = z.int().positive();
const reason = z.string().trim().min(10).max(500);

export const ArticleCreate = component(
  "ArticleCreate",
  z.strictObject({ document: ArticleDocument }),
);
export const ArticleSave = component(
  "ArticleSave",
  z.strictObject({ version, document: ArticleDocument }),
);
export const ArticleSubmit = component(
  "ArticleSubmit",
  z.strictObject({ version }),
);
/** Submit only; discarding a correction still takes ArticleSubmit. */
export const ArticleSubmitRequest = component(
  "ArticleSubmitRequest",
  z.strictObject({ version, correctionNote: correctionNote.optional() }),
);
export const ArticleReview = component(
  "ArticleReview",
  z
    .strictObject({
      version,
      decision: z.enum(["APPROVE", "REJECT"]),
      reason: reason.optional(),
      reviewedSources: z.boolean(),
    })
    .superRefine((input, ctx) => {
      if (input.decision === "APPROVE" && !input.reviewedSources)
        ctx.addIssue({
          code: "custom",
          path: ["reviewedSources"],
          message: "Review the cited sources before approval",
        });
      if (input.decision === "REJECT" && !input.reason)
        ctx.addIssue({
          code: "custom",
          path: ["reason"],
          message: "Explain what needs to change (at least 10 characters)",
        });
    }),
);
export const ArticleUnpublish = component(
  "ArticleUnpublish",
  z.strictObject({ version, reason }),
);
export const ArticleParams = z.strictObject({ id: z.uuid() });
export const ArticleStatus = component(
  "ArticleStatus",
  z.enum(["DRAFT", "IN_REVIEW", "REJECTED", "PUBLISHED"]),
);
export type ArticleStatus = z.infer<typeof ArticleStatus>;
export const ArticleAdminQuery = z.strictObject({
  cursor: z.uuid().optional(),
  status: ArticleStatus.optional(),
});

export const ArticleRevision = component(
  "ArticleRevision",
  z.strictObject({
    version,
    action: z.enum([
      "SAVE",
      "SUBMIT",
      "APPROVE",
      "REJECT",
      "UNPUBLISH",
      "DISCARD",
    ]),
    /** True for steps of a correction to an already published article. */
    isCorrection: z.boolean(),
    editorId: z.uuid(),
    reason: z.string().nullable(),
    createdAt: z.iso.datetime(),
    document: ArticleDocument,
  }),
);
/** A change to a published article, waiting for the same two-person review. */
export const ArticleCorrection = component(
  "ArticleCorrection",
  z.strictObject({
    status: z.enum(["DRAFT", "IN_REVIEW", "REJECTED"]),
    reason: z.string().nullable(),
    document: ArticleDocument,
  }),
);
export const ArticleView = component(
  "ArticleView",
  z.strictObject({
    id: z.uuid(),
    version,
    status: ArticleStatus,
    document: ArticleDocument,
    updatedAt: z.iso.datetime(),
    publishedAt: z.iso.datetime().nullable(),
    reviewReason: z.string().nullable(),
    correctedAt: z.iso.datetime().nullable(),
    correction: ArticleCorrection.nullable(),
    correctionNote: z.string().optional(),
    isOwner: z.boolean(),
    canReview: z.boolean(),
    /** Newest first, latest 10. */
    revisions: z.array(ArticleRevision),
  }),
);
export type ArticleView = z.infer<typeof ArticleView>;
export const ArticleResponse = dataEnvelope("ArticleResponse", ArticleView);
export type ArticleResponse = z.infer<typeof ArticleResponse>;
export const ArticleAdminListResponse = dataEnvelope(
  "ArticleAdminListResponse",
  z.strictObject({
    role: z.enum(["EDITOR", "ADMIN"]),
    items: z.array(
      z.strictObject({
        id: z.uuid(),
        title: z.string(),
        version,
        status: ArticleStatus,
        correctionStatus: z.enum(["DRAFT", "IN_REVIEW", "REJECTED"]).nullable(),
      }),
    ),
    nextCursor: z.uuid().nullable(),
  }),
);
export type ArticleAdminListResponse = z.infer<typeof ArticleAdminListResponse>;

export const PublicArticleListQuery = z.strictObject({
  category: ArticleCategory.optional(),
  cursor: z.uuid().optional(),
  q: z.string().trim().min(2).max(80).refine(noNul).optional(),
});
export type PublicArticleListQuery = z.infer<typeof PublicArticleListQuery>;
export const PublicArticlePathParams = z.strictObject({ slug });
const summaryShape = {
  slug: z.string(),
  title: z.string(),
  summary: z.string(),
  category: ArticleCategory,
  byline: z.string(),
  publishedAt: z.iso.datetime(),
  correctedAt: z.iso.datetime().nullable(),
  isDemo: z.boolean(),
};
export const PublicArticleSummary = component(
  "PublicArticleSummary",
  z.strictObject(summaryShape),
);
export type PublicArticleSummary = z.infer<typeof PublicArticleSummary>;
export const PublicArticle = component(
  "PublicArticle",
  z.strictObject({
    ...summaryShape,
    body: z.string(),
    citations: z.array(ArticleCitation),
    correctionNote: z.string().nullable().optional(),
  }),
);
export type PublicArticle = z.infer<typeof PublicArticle>;
export const PublicArticleListResponse = dataEnvelope(
  "PublicArticleListResponse",
  z.strictObject({
    items: z.array(PublicArticleSummary),
    nextCursor: z.uuid().nullable(),
  }),
);
export type PublicArticleListResponse = z.infer<
  typeof PublicArticleListResponse
>;
export const PublicArticleResponse = dataEnvelope(
  "PublicArticleResponse",
  PublicArticle,
);
export type PublicArticleResponse = z.infer<typeof PublicArticleResponse>;
