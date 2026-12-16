import {
  PublicProductDetailQuery,
  type PublicProductDetailResponse,
  PublicProductListQuery,
  type PublicProductListResponse,
  PublicProductPathParams,
} from "@evone/contracts";
import { createEvoneClient } from "@evone/sdk";
import type { SearchParams } from "./catalogue";

export interface AccessoryFilters {
  category?: string;
  variantId?: string;
  cursor?: string;
}

export type AccessoriesResult =
  | ({
      kind: "ok";
      filters: AccessoryFilters;
    } & PublicProductListResponse["data"])
  | { kind: "invalid-filters" }
  | { kind: "unavailable" };

const first = (value: string | string[] | undefined) =>
  (Array.isArray(value) ? value[0] : value)?.trim() || undefined;

export function parseAccessoryFilters(
  params: SearchParams,
): AccessoryFilters | null {
  const parsed = PublicProductListQuery.safeParse({
    category: first(params.category),
    variantId: first(params.variantId)?.toLowerCase(),
    cursor: first(params.cursor),
  });
  if (!parsed.success) return null;
  const { category, variantId, cursor } = parsed.data;
  return { category, variantId, cursor };
}

export function accessoriesHref(filters: AccessoryFilters): string {
  const query = new URLSearchParams();
  if (filters.category) query.set("category", filters.category);
  if (filters.variantId) query.set("variantId", filters.variantId);
  if (filters.cursor) query.set("cursor", filters.cursor);
  const qs = query.toString();
  return qs ? `/accessories?${qs}` : "/accessories";
}

export async function loadAccessories(
  params: SearchParams,
  options: { apiOrigin?: string; fetch?: typeof fetch } = {},
): Promise<AccessoriesResult> {
  const filters = parseAccessoryFilters(params);
  if (!filters) return { kind: "invalid-filters" };
  const origin = options.apiOrigin ?? process.env.API_BASE_URL;
  if (!origin) {
    console.error("accessories: API_BASE_URL is not set");
    return { kind: "unavailable" };
  }
  try {
    const api = createEvoneClient({
      origin,
      ...(options.fetch ? { fetch: options.fetch } : {}),
    });
    const res = await api.GET("/products", { params: { query: filters } });
    if (res.response.status === 400) return { kind: "invalid-filters" };
    if (!res.data) return { kind: "unavailable" };
    const { categories } = res.data.data;
    if (
      filters.category &&
      !categories.some((item) => item.slug === filters.category)
    )
      return { kind: "invalid-filters" };
    return { kind: "ok", filters, ...res.data.data };
  } catch (error) {
    console.error(
      "accessories: API request failed",
      error instanceof Error ? error.message : error,
    );
    return { kind: "unavailable" };
  }
}

export type AccessoryDetail = PublicProductDetailResponse["data"];
export type AccessoryDetailResult =
  | {
      kind: "ok";
      product: AccessoryDetail;
      variantId?: string;
      /** The URL named a vehicle that is not in the published catalogue. */
      unknownVehicle: boolean;
    }
  | { kind: "not-found" }
  | { kind: "unavailable" };

export const accessoryHref = (slug: string, variantId?: string) =>
  `/accessories/${slug}${variantId ? `?variantId=${variantId}` : ""}`;

export async function loadAccessory(
  slug: string,
  rawVariantId: string | string[] | undefined,
  options: { apiOrigin?: string; fetch?: typeof fetch } = {},
): Promise<AccessoryDetailResult> {
  if (!PublicProductPathParams.safeParse({ slug }).success)
    return { kind: "not-found" };
  const origin = options.apiOrigin ?? process.env.API_BASE_URL;
  if (!origin) {
    console.error("accessories: API_BASE_URL is not set");
    return { kind: "unavailable" };
  }
  const requested = first(rawVariantId)?.toLowerCase();
  const parsed = PublicProductDetailQuery.safeParse({ variantId: requested });
  let variantId = parsed.success ? parsed.data.variantId : undefined;
  try {
    const api = createEvoneClient({
      origin,
      ...(options.fetch ? { fetch: options.fetch } : {}),
    });
    const get = (id: string | undefined) =>
      api.GET("/products/{slug}", {
        params: { path: { slug }, query: { variantId: id } },
      });
    let res = await get(variantId);
    if (res.response.status === 400 && variantId) {
      variantId = undefined;
      res = await get(undefined);
    }
    if (res.response.status === 404) return { kind: "not-found" };
    if (!res.data) return { kind: "unavailable" };
    return {
      kind: "ok",
      product: res.data.data,
      variantId,
      unknownVehicle: !!requested && !variantId,
    };
  } catch (error) {
    console.error(
      "accessories: detail request failed",
      error instanceof Error ? error.message : error,
    );
    return { kind: "unavailable" };
  }
}
