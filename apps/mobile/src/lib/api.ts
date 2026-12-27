import type {
  ArticleCategory,
  PublicArticleListQuery,
  PublicListingListQuery,
  PublicProductListQuery,
  SavingsRequest,
} from "@evone/contracts";
import { createEvoneClient } from "@evone/sdk";

export const PAGE_SIZE = 12;
const TIMEOUT_MS = 8000;

export class NotFoundError extends Error {}

/** Expo inlines only this exact dot-notation expression. */
export const apiOrigin = (): string =>
  String(process.env.EXPO_PUBLIC_API_URL ?? "");

/** React Native has no AbortSignal.timeout, which the SDK's default uses. */
async function timeoutFetch(request: Request): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(request, { signal: controller.signal });
    // fetch can resolve on the headers alone: read the body under the same timer.
    const body = await response.text();
    return new Response(body || null, {
      status: response.status,
      statusText: response.statusText,
      headers: response.headers,
    });
  } finally {
    clearTimeout(timer);
  }
}

function client() {
  const origin = apiOrigin();
  if (!origin)
    throw new Error("This build has no API address (EXPO_PUBLIC_API_URL).");
  return createEvoneClient({ origin, fetch: timeoutFetch });
}

/** Turns an SDK result into data, or an error with words fit for the screen. */
async function unwrap<T>(
  call: (
    api: ReturnType<typeof client>,
  ) => Promise<{ data?: T; response: Response }>,
): Promise<T> {
  const api = client();
  let result: { data?: T; response: Response };
  try {
    result = await call(api);
  } catch {
    throw new Error("Could not reach EVONE. Check your connection.");
  }
  if (result.response.status === 404)
    throw new NotFoundError("This is not available.");
  if (result.response.status === 429)
    throw new Error("Too many requests. Wait a moment, then try again.");
  if (!result.data) throw new Error("EVONE could not load this right now.");
  return result.data;
}

export interface Page<T> {
  items: T[];
  next: string | null;
}

export const listBrands = async () =>
  (await unwrap((api) => api.GET("/brands"))).data;

export type ListingFilters = Partial<
  Pick<
    PublicListingListQuery,
    "vehicleType" | "brandSlug" | "city" | "maxPricePaise" | "sort"
  >
>;

export async function listListings(filters: ListingFilters, cursor?: string) {
  const body = await unwrap((api) =>
    api.GET("/listings", {
      params: { query: { ...filters, cursor, limit: PAGE_SIZE } },
    }),
  );
  return { items: body.data, next: body.page.nextCursor };
}

export const getListing = async (slug: string) =>
  (
    await unwrap((api) =>
      api.GET("/used-evs/{slug}", { params: { path: { slug } } }),
    )
  ).data;

export async function listModels(
  filters: {
    brandId?: string;
    vehicleType?: PublicListingListQuery["vehicleType"];
  },
  cursor?: string,
) {
  const body = await unwrap((api) =>
    api.GET("/models", {
      params: { query: { ...filters, cursor, limit: PAGE_SIZE } },
    }),
  );
  return { items: body.data, next: body.page.nextCursor };
}

export const getModel = async (brandSlug: string, modelSlug: string) =>
  (
    await unwrap((api) =>
      api.GET("/brands/{brandSlug}/models/{modelSlug}", {
        params: { path: { brandSlug, modelSlug } },
      }),
    )
  ).data;

export const getVariant = async (id: string) =>
  (
    await unwrap((api) =>
      api.GET("/variants/{id}", { params: { path: { id } } }),
    )
  ).data;

export async function listProducts(
  filters: Pick<PublicProductListQuery, "category" | "variantId">,
  cursor?: string,
) {
  const { data } = await unwrap((api) =>
    api.GET("/products", { params: { query: { ...filters, cursor } } }),
  );
  return {
    items: data.products,
    next: data.nextCursor,
    categories: data.categories,
    vehicles: data.vehicles,
  };
}

export const getProduct = async (slug: string, variantId?: string) =>
  (
    await unwrap((api) =>
      api.GET("/products/{slug}", {
        params: { path: { slug }, query: { variantId } },
      }),
    )
  ).data;

export async function listArticles(
  filters: Pick<PublicArticleListQuery, "category">,
  cursor?: string,
) {
  const { data } = await unwrap((api) =>
    api.GET("/articles", { params: { query: { ...filters, cursor } } }),
  );
  return { items: data.items, next: data.nextCursor };
}

export const getArticle = async (slug: string) =>
  (
    await unwrap((api) =>
      api.GET("/articles/{slug}", { params: { path: { slug } } }),
    )
  ).data;

export const estimateSavings = async (body: SavingsRequest) =>
  (await unwrap((api) => api.POST("/calculators/ev-savings", { body }))).data;

export const ARTICLE_CATEGORY_LABEL: Record<ArticleCategory, string> = {
  NEWS: "News",
  GUIDE: "Buying guide",
  OPINION: "Opinion",
  REVIEW: "Review",
};
