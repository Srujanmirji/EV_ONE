import {
  type BrandSummary,
  type PublicListingDetail,
  PublicListingListQuery,
  PublicListingPathParams,
  PublicListingSort,
  type PublicListingSummary,
} from "@evone/contracts";
import { createEvoneClient } from "@evone/sdk";
import type { DetailResult, SearchParams } from "./catalogue";
import {
  formatInrFromPaise,
  formatKilometres,
  SELLER_TYPE_LABEL,
  VEHICLE_TYPE_LABEL,
} from "./format";
import { logError } from "./log";

export const USED_EV_PAGE_SIZE = 12;

export interface UsedEvFilters {
  vehicleType?: PublicListingSummary["vehicle"]["model"]["vehicleType"];
  sellerType?: PublicListingSummary["sellerType"];
  brandSlug?: string;
  modelSlug?: string;
  city?: string;
  minPricePaise?: string;
  maxPricePaise?: string;
  minPriceInr?: string;
  maxPriceInr?: string;
  minYear?: number;
  maxYear?: number;
  maxOdometerKm?: number;
  sort: PublicListingSort;
  cursor?: string;
}

export interface UsedEvModel {
  slug: string;
  name: string;
}

export type UsedEvsResult =
  | {
      kind: "ok";
      filters: UsedEvFilters;
      brands: BrandSummary[];
      /** Models of the chosen brand; empty when no brand is chosen. */
      models: UsedEvModel[];
      listings: PublicListingSummary[];
      nextCursor: string | null;
    }
  | {
      kind: "invalid-filters";
      brands: BrandSummary[];
      /** What was asked for, so the form can offer it back for editing. */
      filters: UsedEvFilters;
      message?: string;
    }
  | { kind: "unavailable" };

const ALLOWED_KEYS = new Set([
  "vehicleType",
  "sellerType",
  "brandSlug",
  "modelSlug",
  "city",
  "minPriceInr",
  "maxPriceInr",
  "minPricePaise",
  "maxPricePaise",
  "minYear",
  "maxYear",
  "maxOdometerKm",
  "sort",
  "cursor",
]);

const first = (value: string | string[] | undefined) =>
  (Array.isArray(value) ? value[0] : value)?.trim() || undefined;

/** People group digits ("5,00,000"); the commas and spaces carry no value. */
const ungrouped = (value: string | undefined) => value?.replace(/[,\s]/g, "");

function resolvePriceBound(
  inrRaw: string | undefined,
  paiseRaw: string | undefined,
): { paise?: string; inr?: string } | null {
  if (inrRaw !== undefined && paiseRaw !== undefined) return null;
  if (inrRaw !== undefined) {
    // Paise are accepted so the form can resubmit a paise-only URL bound.
    const match = /^([1-9]\d{0,14})(?:\.(\d\d))?$/.exec(ungrouped(inrRaw)!);
    if (!match) return null;
    const [, rupees, fraction = "00"] = match;
    return {
      paise: (BigInt(rupees!) * 100n + BigInt(fraction)).toString(),
      inr: fraction === "00" ? rupees : undefined,
    };
  }
  if (paiseRaw !== undefined) {
    if (!/^[1-9]\d{0,18}$/.test(paiseRaw)) return null;
    const total = BigInt(paiseRaw);
    return {
      paise: paiseRaw,
      inr: total % 100n === 0n ? (total / 100n).toString() : undefined,
    };
  }
  return {};
}

export function parseUsedEvFilters(params: SearchParams): UsedEvFilters | null {
  for (const [key, value] of Object.entries(params)) {
    if (first(value) !== undefined && !ALLOWED_KEYS.has(key)) {
      return null;
    }
  }

  const minPrice = resolvePriceBound(
    first(params.minPriceInr),
    first(params.minPricePaise),
  );
  const maxPrice = resolvePriceBound(
    first(params.maxPriceInr),
    first(params.maxPricePaise),
  );
  if (!minPrice || !maxPrice) return null;

  const parsed = PublicListingListQuery.safeParse({
    vehicleType: first(params.vehicleType),
    sellerType: first(params.sellerType),
    brandSlug: first(params.brandSlug),
    modelSlug: first(params.modelSlug),
    city: first(params.city),
    minPricePaise: minPrice.paise,
    maxPricePaise: maxPrice.paise,
    minYear: first(params.minYear),
    maxYear: first(params.maxYear),
    maxOdometerKm: ungrouped(first(params.maxOdometerKm)),
    sort: first(params.sort),
    cursor: first(params.cursor),
    limit: USED_EV_PAGE_SIZE,
  });
  if (!parsed.success) return null;

  const d = parsed.data;
  if (
    d.minPricePaise !== undefined &&
    d.maxPricePaise !== undefined &&
    BigInt(d.minPricePaise) > BigInt(d.maxPricePaise)
  ) {
    return null;
  }
  if (
    d.minYear !== undefined &&
    d.maxYear !== undefined &&
    d.minYear > d.maxYear
  ) {
    return null;
  }

  return {
    vehicleType: d.vehicleType,
    sellerType: d.sellerType,
    brandSlug: d.brandSlug,
    modelSlug: d.modelSlug,
    city: d.city,
    minPricePaise: d.minPricePaise,
    maxPricePaise: d.maxPricePaise,
    minPriceInr: minPrice.inr,
    maxPriceInr: maxPrice.inr,
    minYear: d.minYear,
    maxYear: d.maxYear,
    maxOdometerKm: d.maxOdometerKm,
    sort: d.sort,
    cursor: d.cursor,
  };
}

/** A refused search as typed, field by field: one bad value keeps the rest. */
function refusedFilters(params: SearchParams): UsedEvFilters {
  const year = (value: string | undefined) => Number(value) || undefined;
  return {
    vehicleType: first(params.vehicleType) as UsedEvFilters["vehicleType"],
    sellerType: first(params.sellerType) as UsedEvFilters["sellerType"],
    brandSlug: first(params.brandSlug),
    modelSlug: first(params.modelSlug),
    city: first(params.city),
    minPriceInr: first(params.minPriceInr),
    maxPriceInr: first(params.maxPriceInr),
    minPricePaise: first(params.minPricePaise),
    maxPricePaise: first(params.maxPricePaise),
    minYear: year(first(params.minYear)),
    maxYear: year(first(params.maxYear)),
    maxOdometerKm: year(ungrouped(first(params.maxOdometerKm))),
    sort: PublicListingSort.catch("PRICE_ASC").parse(first(params.sort)),
  };
}

/** Why a link with an inverted range was refused, if that is the reason. */
export function usedEvRangeMessage(params: SearchParams): string | undefined {
  const min = resolvePriceBound(
    first(params.minPriceInr),
    first(params.minPricePaise),
  )?.paise;
  const max = resolvePriceBound(
    first(params.maxPriceInr),
    first(params.maxPricePaise),
  )?.paise;
  if (min && max && BigInt(min) > BigInt(max)) {
    return "The minimum price is higher than the maximum price.";
  }
  if (Number(first(params.minYear)) > Number(first(params.maxYear))) {
    return "The minimum model year is later than the maximum model year.";
  }
  return undefined;
}

/** One removable chip per active filter; `href` is the same search without it. */
export function usedEvFilterChips(
  filters: UsedEvFilters,
  brands: { slug: string; name: string }[],
  models: UsedEvModel[],
): { label: string; href: string }[] {
  const chips: { label: string; href: string }[] = [];
  const add = (
    value: unknown,
    label: () => string,
    ...keys: (keyof UsedEvFilters)[]
  ) => {
    if (value === undefined) return;
    const rest: Partial<UsedEvFilters> = { ...filters, cursor: undefined };
    for (const key of keys) delete rest[key];
    chips.push({ label: label(), href: usedEvsHref(rest) });
  };
  const nameOf = (list: UsedEvModel[], slug: string) =>
    list.find((item) => item.slug === slug)?.name ?? slug;

  const f = filters;
  add(
    f.brandSlug,
    () => `Brand: ${nameOf(brands, f.brandSlug!)}`,
    "brandSlug",
    "modelSlug",
  );
  add(f.modelSlug, () => `Model: ${nameOf(models, f.modelSlug!)}`, "modelSlug");
  add(
    f.vehicleType,
    () => `Type: ${VEHICLE_TYPE_LABEL[f.vehicleType!]}`,
    "vehicleType",
  );
  add(
    f.sellerType,
    () => `Seller: ${SELLER_TYPE_LABEL[f.sellerType!]}`,
    "sellerType",
  );
  add(f.city, () => `City: ${f.city}`, "city");
  add(
    f.minPricePaise,
    () => `Min price: ${formatInrFromPaise(f.minPricePaise!)}`,
    "minPricePaise",
    "minPriceInr",
  );
  add(
    f.maxPricePaise,
    () => `Max price: ${formatInrFromPaise(f.maxPricePaise!)}`,
    "maxPricePaise",
    "maxPriceInr",
  );
  add(f.minYear, () => `From year: ${f.minYear}`, "minYear");
  add(f.maxYear, () => `Up to year: ${f.maxYear}`, "maxYear");
  add(
    f.maxOdometerKm,
    () => `Max kilometres: ${formatKilometres(f.maxOdometerKm!)}`,
    "maxOdometerKm",
  );
  return chips;
}

export function activeUsedEvFilterCount(filters: UsedEvFilters): number {
  return [
    filters.vehicleType,
    filters.sellerType,
    filters.brandSlug,
    filters.modelSlug,
    filters.city,
    filters.minPricePaise,
    filters.maxPricePaise,
    filters.minYear,
    filters.maxYear,
    filters.maxOdometerKm,
  ].filter((value) => value !== undefined).length;
}

export function usedEvsHref(filters: Partial<UsedEvFilters>): string {
  const query = new URLSearchParams();
  if (filters.brandSlug) query.set("brandSlug", filters.brandSlug);
  if (filters.modelSlug) query.set("modelSlug", filters.modelSlug);
  if (filters.vehicleType) query.set("vehicleType", filters.vehicleType);
  if (filters.sellerType) query.set("sellerType", filters.sellerType);
  if (filters.city) query.set("city", filters.city);
  if (filters.minPriceInr) {
    query.set("minPriceInr", filters.minPriceInr);
  } else if (filters.minPricePaise) {
    query.set("minPricePaise", filters.minPricePaise);
  }
  if (filters.maxPriceInr) {
    query.set("maxPriceInr", filters.maxPriceInr);
  } else if (filters.maxPricePaise) {
    query.set("maxPricePaise", filters.maxPricePaise);
  }
  if (filters.minYear !== undefined)
    query.set("minYear", String(filters.minYear));
  if (filters.maxYear !== undefined)
    query.set("maxYear", String(filters.maxYear));
  if (filters.maxOdometerKm !== undefined)
    query.set("maxOdometerKm", String(filters.maxOdometerKm));
  if (filters.sort && filters.sort !== "PRICE_ASC")
    query.set("sort", filters.sort);
  if (filters.cursor) query.set("cursor", filters.cursor);
  const qs = query.toString();
  return qs ? `/used-evs?${qs}` : "/used-evs";
}

export const usedEvDetailHref = (slug: string) => `/used-evs/${slug}`;

export interface UsedEvDetailData {
  listing: PublicListingDetail;
  related: Promise<PublicListingSummary[]>;
}

export async function loadUsedEvDetail(
  slug: string,
  options: { apiOrigin?: string; fetch?: typeof fetch } = {},
): Promise<DetailResult<UsedEvDetailData>> {
  const parsed = PublicListingPathParams.safeParse({ slug });
  if (!parsed.success) return { kind: "not-found" };

  const origin = options.apiOrigin ?? process.env.API_BASE_URL;
  if (!origin) {
    logError("web.api_not_configured", "used-evs");
    return { kind: "unavailable" };
  }
  try {
    const api = createEvoneClient({
      origin,
      ...(options.fetch ? { fetch: options.fetch } : {}),
    });
    const res = await api.GET("/used-evs/{slug}", {
      params: { path: { slug: parsed.data.slug } },
    });
    if (res.response.status === 404) {
      return { kind: "not-found" };
    }
    if (!res.data) return { kind: "unavailable" };

    const listing = res.data.data;
    // Related results may load after the route has resolved listing visibility.
    const related = api
      .GET("/listings", {
        params: {
          query: { vehicleType: listing.vehicle.model.vehicleType, limit: 4 },
        },
      })
      .then(
        ({ data }) =>
          data?.data.filter((item) => item.id !== listing.id).slice(0, 3) ?? [],
      )
      .catch(() => []);

    return { kind: "ok", data: { listing, related } };
  } catch {
    logError("web.api_request_failed", "used-evs");
    return { kind: "unavailable" };
  }
}

export async function loadUsedEvs(
  params: SearchParams,
  options: { apiOrigin?: string; fetch?: typeof fetch } = {},
): Promise<UsedEvsResult> {
  const origin = options.apiOrigin ?? process.env.API_BASE_URL;
  if (!origin) {
    logError("web.api_not_configured", "used-evs");
    return { kind: "unavailable" };
  }
  const api = createEvoneClient({
    origin,
    ...(options.fetch ? { fetch: options.fetch } : {}),
  });
  try {
    const brands = await api.GET("/brands");
    if (!brands.data) return { kind: "unavailable" };
    const filters = parseUsedEvFilters(params);
    if (!filters) {
      return {
        kind: "invalid-filters",
        brands: brands.data.data,
        filters: refusedFilters(params),
        message: usedEvRangeMessage(params),
      };
    }

    let models: UsedEvModel[] = [];
    const brand = brands.data.data.find((b) => b.slug === filters.brandSlug);
    if (brand) {
      // shortcut: one page of 50 models per brand; follow the cursor if a brand has more.
      const res = await api.GET("/models", {
        params: { query: { brandId: brand.id, limit: 50 } },
      });
      // Without the list the chosen model is left as the link gave it.
      if (res.data) {
        models = res.data.data.map(({ slug, name }) => ({ slug, name }));
        // Only a complete list can prove the model is not this brand's.
        if (
          !res.data.page.nextCursor &&
          !models.some((m) => m.slug === filters.modelSlug)
        ) {
          filters.modelSlug = undefined;
        }
      }
    }

    const listings = await api.GET("/listings", {
      params: {
        query: {
          vehicleType: filters.vehicleType,
          sellerType: filters.sellerType,
          brandSlug: filters.brandSlug,
          modelSlug: filters.modelSlug,
          city: filters.city,
          minPricePaise: filters.minPricePaise,
          maxPricePaise: filters.maxPricePaise,
          minYear: filters.minYear,
          maxYear: filters.maxYear,
          maxOdometerKm: filters.maxOdometerKm,
          sort: filters.sort,
          cursor: filters.cursor,
          limit: USED_EV_PAGE_SIZE,
        },
      },
    });
    if (listings.response.status === 400) {
      return { kind: "invalid-filters", brands: brands.data.data, filters };
    }
    if (!listings.data) return { kind: "unavailable" };
    return {
      kind: "ok",
      filters,
      brands: brands.data.data,
      models,
      listings: listings.data.data,
      nextCursor: listings.data.page.nextCursor,
    };
  } catch {
    logError("web.api_request_failed", "used-evs");
    return { kind: "unavailable" };
  }
}
