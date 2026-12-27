import {
  BadRequestException,
  Controller,
  Get,
  Inject,
  NotFoundException,
  Param,
  Query,
  Req,
} from "@nestjs/common";
import type { Request } from "express";
import {
  ArticleDocument,
  PublicArticleListQuery,
  type PublicArticleListResponse,
  PublicArticlePathParams,
  type PublicArticleResponse,
} from "@evone/contracts";
import type { DbClient, Prisma } from "@evone/db";
import { requestIdOf } from "../common/request-id.js";
import { parseRequest } from "../common/validation.js";
import { API_CONFIG } from "../config/config.token.js";
import type { ApiConfig } from "../config/env.js";
import { DB_CLIENT } from "../database/database.token.js";

const PAGE = 12;

const summary = (row: {
  document: unknown;
  publishedAt: Date | null;
  correctedAt: Date | null;
  isDemo: boolean;
}) => {
  const doc = ArticleDocument.parse(row.document);
  return {
    slug: doc.slug,
    title: doc.title,
    summary: doc.summary,
    category: doc.category,
    byline: doc.byline,
    // The database requires published_at on every PUBLISHED row.
    publishedAt: row.publishedAt!.toISOString(),
    correctedAt: row.correctedAt?.toISOString() ?? null,
    isDemo: row.isDemo,
  };
};

@Controller("articles")
export class PublicArticleController {
  private readonly published: { status: "PUBLISHED"; isDemo?: false };

  constructor(
    @Inject(DB_CLIENT) private readonly db: DbClient,
    @Inject(API_CONFIG) config: ApiConfig,
  ) {
    this.published = {
      status: "PUBLISHED",
      ...(config.NODE_ENV === "production" ? { isDemo: false } : {}),
    };
  }

  @Get()
  async list(
    @Query() query: unknown,
    @Req() req: Request,
  ): Promise<PublicArticleListResponse> {
    const { category, cursor, q } = parseRequest(PublicArticleListQuery, query);
    // Each clause is its own AND entry: cursor and search both need an OR.
    const and: Prisma.ArticleWhereInput[] = [];
    if (category)
      and.push({ document: { path: ["category"], equals: category } });
    if (q) {
      // Prisma passes LIKE wildcards through, so they are escaped here.
      const string_contains = q.replace(/[\\%_]/g, "\\$&");
      and.push({
        OR: ["title", "summary"].map((field) => ({
          document: { path: [field], string_contains, mode: "insensitive" },
        })),
      });
    }
    if (cursor) {
      const row = await this.db.article.findFirst({
        where: { id: cursor, ...this.published },
        select: { id: true, publishedAt: true },
      });
      if (!row) throw new BadRequestException("Invalid cursor");
      and.push({
        OR: [
          { publishedAt: { lt: row.publishedAt! } },
          { publishedAt: row.publishedAt, id: { lt: row.id } },
        ],
      });
    }
    const rows = await this.db.article.findMany({
      where: { ...this.published, AND: and },
      orderBy: [{ publishedAt: "desc" }, { id: "desc" }],
      take: PAGE + 1,
    });
    const items = rows.slice(0, PAGE);
    return {
      data: {
        items: items.map(summary),
        nextCursor: rows.length > PAGE ? items.at(-1)!.id : null,
      },
      meta: { requestId: requestIdOf(req) },
    };
  }

  @Get(":slug")
  async detail(
    @Param() params: unknown,
    @Req() req: Request,
  ): Promise<PublicArticleResponse> {
    const { slug } = parseRequest(PublicArticlePathParams, params);
    const row = await this.db.article.findFirst({
      where: { slug, ...this.published },
    });
    if (!row) throw new NotFoundException("Article not found");
    const { body, citations } = ArticleDocument.parse(row.document);
    return {
      data: {
        ...summary(row),
        body,
        citations,
        // Only the note of an applied correction; `correctionNote` is pending.
        correctionNote: row.correctedNote,
      },
      meta: { requestId: requestIdOf(req) },
    };
  }
}
