import {
  type ArticleCategory,
  PublicArticleListQuery,
  type PublicArticleListResponse,
  PublicArticlePathParams,
  type PublicArticleResponse,
} from "@evone/contracts";
import { createEvoneClient } from "@evone/sdk";
import type { SearchParams } from "./catalogue";

export const categoryLabels: Record<ArticleCategory, string> = {
  NEWS: "News",
  GUIDE: "Buying guide",
  OPINION: "Opinion",
  REVIEW: "Review",
};

export const articleHref = (slug: string) => `/news/${slug}`;

export function newsHref(filters: {
  category?: ArticleCategory;
  cursor?: string;
}) {
  const query = new URLSearchParams();
  if (filters.category) query.set("category", filters.category);
  if (filters.cursor) query.set("cursor", filters.cursor);
  const qs = query.toString();
  return qs ? `/news?${qs}` : "/news";
}

type Options = { apiOrigin?: string; fetch?: typeof fetch };

function client(options: Options) {
  const origin = options.apiOrigin ?? process.env.API_BASE_URL;
  if (!origin) {
    console.error("articles: API_BASE_URL is not set");
    return null;
  }
  return createEvoneClient({
    origin,
    ...(options.fetch ? { fetch: options.fetch } : {}),
  });
}

export async function loadArticles(
  params: SearchParams,
  options: Options = {},
) {
  const first = (value: string | string[] | undefined) =>
    (Array.isArray(value) ? value[0] : value) || undefined;
  const parsed = PublicArticleListQuery.safeParse({
    category: first(params.category),
    cursor: first(params.cursor),
  });
  if (!parsed.success) return { kind: "invalid-filters" as const };
  const filters = parsed.data;
  const api = client(options);
  if (!api) return { kind: "unavailable" as const };
  try {
    const res = await api.GET("/articles", { params: { query: filters } });
    if (res.response.status === 400)
      return { kind: "invalid-filters" as const };
    if (!res.data) return { kind: "unavailable" as const };
    const data: PublicArticleListResponse["data"] = res.data.data;
    return { kind: "ok" as const, filters, ...data };
  } catch (error) {
    console.error(
      "articles: list request failed",
      error instanceof Error ? error.message : error,
    );
    return { kind: "unavailable" as const };
  }
}

export async function loadArticle(slug: string, options: Options = {}) {
  if (!PublicArticlePathParams.safeParse({ slug }).success)
    return { kind: "not-found" as const };
  const api = client(options);
  if (!api) return { kind: "unavailable" as const };
  try {
    const res = await api.GET("/articles/{slug}", {
      params: { path: { slug } },
    });
    if (res.response.status === 404) return { kind: "not-found" as const };
    if (!res.data) return { kind: "unavailable" as const };
    const article: PublicArticleResponse["data"] = res.data.data;
    return { kind: "ok" as const, article };
  } catch (error) {
    console.error(
      "articles: detail request failed",
      error instanceof Error ? error.message : error,
    );
    return { kind: "unavailable" as const };
  }
}
