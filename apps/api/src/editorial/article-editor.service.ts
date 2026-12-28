import { randomUUID } from "node:crypto";
import {
  HttpException,
  Inject,
  Injectable,
  ServiceUnavailableException,
} from "@nestjs/common";
import { Prisma, type DbClient } from "@evone/db";
import { ArticleDocument } from "@evone/contracts";
import type {
  ArticleAdminListResponse,
  ArticleResponse,
  ArticleStatus,
  ArticleView,
} from "@evone/contracts";
import type { AuthenticatedActor } from "../identity/actor.js";
import { API_CONFIG } from "../config/config.token.js";
import type { ApiConfig } from "../config/env.js";
import { DB_CLIENT } from "../database/database.token.js";
import { reportError } from "../observability/telemetry.js";

type Command =
  | { kind: "list"; cursor?: string; status?: ArticleStatus }
  | { kind: "get"; id: string }
  | { kind: "create"; document: ArticleDocument }
  | { kind: "save"; id: string; version: number; document: ArticleDocument }
  | { kind: "submit"; id: string; version: number; correctionNote?: string }
  | { kind: "discard"; id: string; version: number }
  | {
      kind: "review";
      id: string;
      version: number;
      decision: "APPROVE" | "REJECT";
      reason?: string;
      reviewedSources: boolean;
    }
  | { kind: "unpublish"; id: string; version: number; reason: string };

type CorrectionStatus = "DRAFT" | "IN_REVIEW" | "REJECTED";

const actions = {
  list: "ARTICLE_READ",
  get: "ARTICLE_READ",
  create: "ARTICLE_WRITE",
  save: "ARTICLE_WRITE",
  submit: "ARTICLE_SUBMIT",
  review: "ARTICLE_REVIEW",
  unpublish: "ARTICLE_REVIEW",
  discard: "ARTICLE_WRITE",
} as const;

const noCorrection = {
  correction: Prisma.DbNull,
  correctionStatus: null,
  correctionReason: null,
  correctionNote: null,
};
/** Parsing puts keys in schema order, so equal documents print the same. */
const sameDocument = (a: unknown, b: unknown) =>
  JSON.stringify(ArticleDocument.parse(a)) ===
  JSON.stringify(ArticleDocument.parse(b));

/** Copy of the catalogue draft/review workflow, with revisions and unpublish. */
@Injectable()
export class ArticleEditorService {
  constructor(
    @Inject(DB_CLIENT) private readonly db: DbClient,
    @Inject(API_CONFIG) private readonly config: ApiConfig,
  ) {}

  async run(
    actor: AuthenticatedActor,
    requestId: string,
    command: Command,
    retryConflict = true,
  ): Promise<{
    data: ArticleView | ArticleAdminListResponse["data"];
    meta: ArticleResponse["meta"];
  }> {
    const id = "id" in command ? command.id.toLowerCase() : randomUUID();
    try {
      const result = await this.db.$transaction(async (tx) => {
        const user = await tx.user.findUnique({
          where: {
            authIssuer_authProviderId: {
              authIssuer: actor.issuer,
              authProviderId: actor.subject,
            },
          },
          include: {
            roles: {
              where: {
                active: true,
                scopeType: "GLOBAL",
                scopeId: null,
                role: { in: ["EDITOR", "ADMIN"] },
                OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
              },
            },
          },
        });
        const admin =
          user?.roles.some((role) => role.role === "ADMIN") ?? false;
        const audit = (allowed: boolean) =>
          tx.auditEvent.create({
            data: {
              actorUserId: user?.id ?? null,
              scope: "ACCOUNT",
              scopeId: user?.id ?? id,
              resourceId: command.kind === "list" ? null : id,
              action: actions[command.kind],
              outcome: allowed ? "ALLOWED" : "DENIED",
              requestId,
            },
          });
        const deny = async (status: number, message: string) => {
          await audit(false);
          return { error: { status, message } };
        };
        if (!user || user.status !== "ACTIVE" || user.roles.length === 0)
          return deny(403, "Editorial permission required");

        if (command.kind === "list") {
          const cursor = command.cursor?.toLowerCase();
          const rows = await tx.article.findMany({
            where: {
              ...(admin ? {} : { ownerId: user.id }),
              // Not `skip: 1`: the cursor row may have left the filter.
              ...(cursor ? { id: { not: cursor } } : {}),
              // A submitted correction stays PUBLISHED while it waits.
              ...(command.status === "IN_REVIEW"
                ? {
                    OR: [
                      { status: command.status },
                      { correctionStatus: command.status },
                    ],
                  }
                : { status: command.status }),
            },
            orderBy: [{ createdAt: "desc" }, { id: "desc" }],
            ...(cursor ? { cursor: { id: cursor } } : {}),
            take: 21,
            select: {
              id: true,
              document: true,
              version: true,
              status: true,
              correctionStatus: true,
            },
          });
          const items = rows.slice(0, 20).map((row) => ({
            id: row.id,
            title: ArticleDocument.parse(row.document).title,
            version: row.version,
            status: row.status,
            correctionStatus: row.correctionStatus as CorrectionStatus | null,
          }));
          await audit(true);
          return {
            data: {
              role: admin ? ("ADMIN" as const) : ("EDITOR" as const),
              items,
              nextCursor: rows.length > 20 ? items.at(-1)!.id : null,
            },
          };
        }

        const view = async (): Promise<ArticleView> => {
          const row = await tx.article.findUniqueOrThrow({
            where: { id },
            include: { revisions: { orderBy: { version: "desc" }, take: 10 } },
          });
          return {
            id: row.id,
            version: row.version,
            status: row.status,
            document: ArticleDocument.parse(row.document),
            updatedAt: row.updatedAt.toISOString(),
            publishedAt: row.publishedAt?.toISOString() ?? null,
            reviewReason: row.reviewReason,
            correctedAt: row.correctedAt?.toISOString() ?? null,
            correction: row.correctionStatus
              ? {
                  status: row.correctionStatus as CorrectionStatus,
                  reason: row.correctionReason,
                  document: ArticleDocument.parse(row.correction),
                }
              : null,
            ...(row.correctionNote === null
              ? {}
              : { correctionNote: row.correctionNote }),
            isOwner: row.ownerId === user.id,
            canReview:
              admin &&
              row.ownerId !== user.id &&
              (row.status === "IN_REVIEW" ||
                row.correctionStatus === "IN_REVIEW"),
            revisions: row.revisions.map((revision) => ({
              version: revision.version,
              action: revision.action,
              editorId: revision.editorId,
              reason: revision.reason,
              isCorrection: revision.isCorrection,
              createdAt: revision.createdAt.toISOString(),
              document: ArticleDocument.parse(revision.document),
            })),
          };
        };
        const record = async (
          action: Prisma.ArticleRevisionUncheckedCreateInput["action"],
          version: number,
          document: ArticleDocument,
          reason: string | null = null,
          isCorrection = false,
        ) => {
          await tx.articleRevision.create({
            data: {
              articleId: id,
              version,
              action,
              editorId: user.id,
              reason,
              document,
              isCorrection,
            },
          });
          await audit(true);
          return { data: await view() };
        };
        const slugTaken = async (slug: string) =>
          !!(await tx.article.findFirst({
            where: { slug, id: { not: id } },
            select: { id: true },
          }));

        if (command.kind === "create") {
          if (await slugTaken(command.document.slug))
            return deny(409, "This article slug is already in use");
          await tx.article.create({
            data: {
              id,
              ownerId: user.id,
              slug: command.document.slug,
              document: command.document,
              isDemo: this.config.NODE_ENV !== "production",
            },
          });
          return record("SAVE", 1, command.document);
        }

        await tx.$queryRaw`SELECT id FROM articles WHERE id = ${id}::uuid FOR UPDATE`;
        const article = await tx.article.findUnique({ where: { id } });
        if (!article || (!admin && article.ownerId !== user.id))
          return deny(404, "Article not found");
        if (command.kind === "get") {
          await audit(true);
          return { data: await view() };
        }
        const owner = article.ownerId === user.id;
        if ((command.kind === "save" || command.kind === "submit") && !owner)
          return deny(403, "Only the article owner can change it");
        if (command.kind === "review" && (!admin || owner))
          return deny(403, "A different admin must review this article");
        if (command.version !== article.version)
          return deny(409, "This article changed. Reload before continuing.");
        const version = article.version + 1;
        const published = article.status === "PUBLISHED";

        if (command.kind === "save" && published) {
          if (article.correctionStatus === "IN_REVIEW")
            return deny(409, "A submitted correction cannot be edited");
          if (command.document.slug !== article.slug)
            return deny(409, "A correction cannot change the web address");
          await tx.article.update({
            where: { id },
            data: {
              correction: command.document,
              correctionStatus: "DRAFT",
              correctionReason: null,
              version,
            },
          });
          return record("SAVE", version, command.document, null, true);
        }

        if (command.kind === "save") {
          if (!["DRAFT", "REJECTED"].includes(article.status))
            return deny(409, "Only a draft or rejected article can be edited");
          if (await slugTaken(command.document.slug))
            return deny(409, "This article slug is already in use");
          await tx.article.update({
            where: { id },
            data: {
              slug: command.document.slug,
              document: command.document,
              status: "DRAFT",
              version,
              reviewReason: null,
              reviewerId: null,
              reviewedAt: null,
            },
          });
          return record("SAVE", version, command.document);
        }

        // What the workflow is acting on: the pending correction of a
        // published article, otherwise the article itself.
        const state = published ? article.correctionStatus : article.status;
        const document = ArticleDocument.parse(
          (published && article.correction) || article.document,
        );
        if (command.kind === "submit") {
          if (state !== "DRAFT")
            return deny(409, "Only a saved draft can be submitted");
          if (!document.citations.length)
            return deny(409, "Add at least one citation before submitting");
          // Approving it would show a correction date with nothing corrected.
          if (published && sameDocument(document, article.document))
            return deny(409, "The correction does not change anything");
          if (published && !command.correctionNote)
            return deny(409, "Say what changed before submitting a correction");
          await tx.article.update({
            where: { id },
            data: published
              ? {
                  correctionStatus: "IN_REVIEW",
                  correctionNote: command.correctionNote,
                  version,
                }
              : { status: "IN_REVIEW", version },
          });
          // The note stays on the revisions; the live column is overwritten.
          return record(
            "SUBMIT",
            version,
            document,
            published ? command.correctionNote : null,
            published,
          );
        }

        if (command.kind === "discard") {
          if (!published || !article.correctionStatus)
            return deny(409, "There is no correction to discard");
          await tx.article.update({
            where: { id },
            data: { ...noCorrection, version },
          });
          return record("DISCARD", version, document, null, true);
        }

        // Unpublishing returns the article to its owner for correction.
        if (command.kind === "unpublish") {
          if (article.status !== "PUBLISHED")
            return deny(409, "Only a published article can be unpublished");
          await tx.article.update({
            where: { id },
            data: {
              status: "DRAFT",
              version,
              reviewerId: null,
              reviewedAt: null,
              publishedAt: null,
              correctedAt: null,
              correctedNote: null,
              // A pending correction is dropped; its text stays in revisions.
              ...noCorrection,
            },
          });
          return record(
            "UNPUBLISH",
            version,
            ArticleDocument.parse(article.document),
            command.reason,
          );
        }

        if (state !== "IN_REVIEW")
          return deny(409, "Only a submitted article can be reviewed");
        const reviewedAt = new Date();
        const approve = command.decision === "APPROVE";
        const reason = approve ? null : command.reason!;
        if (published) {
          await tx.article.update({
            where: { id },
            data: approve
              ? {
                  ...noCorrection,
                  document,
                  reviewerId: user.id,
                  reviewedAt,
                  correctedAt: reviewedAt,
                  // The database refuses any other text than the reviewed one.
                  correctedNote: article.correctionNote,
                  version,
                }
              : {
                  correctionStatus: "REJECTED",
                  correctionReason: reason,
                  version,
                },
          });
          return record(
            command.decision,
            version,
            document,
            approve ? article.correctionNote : reason,
            true,
          );
        }
        await tx.article.update({
          where: { id },
          data: {
            status: approve ? "PUBLISHED" : "REJECTED",
            version,
            reviewerId: user.id,
            reviewedAt,
            publishedAt: approve ? reviewedAt : null,
            reviewReason: reason,
          },
        });
        return record(command.decision, version, document, reason);
      });
      if ("error" in result)
        throw new HttpException(result.error.message, result.error.status);
      return { data: result.data, meta: { requestId } };
    } catch (error) {
      if (error instanceof HttpException) throw error;
      // A competing slug may win after the precheck; retry once to commit the denial audit.
      if (
        retryConflict &&
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        error.code === "P2002"
      )
        return this.run(actor, requestId, command, false);
      reportError("article.operation_failed", { requestId });
      throw new ServiceUnavailableException();
    }
  }
}
