import {
  ChargerListQuery,
  type ChargerListResponse,
  ChargerStationParams,
  type ChargerStation,
} from "@evone/contracts";
import { createEvoneClient } from "@evone/sdk";
import type { SearchParams } from "../catalogue";
import { logError } from "../log";

export type StationsResult =
  | ({
      kind: "ok";
      filters: ChargerListQuery;
    } & ChargerListResponse["data"])
  | { kind: "invalid-filters" }
  | { kind: "unavailable" };

export type StationResult =
  | { kind: "ok"; station: ChargerStation }
  | { kind: "not-found" }
  | { kind: "unavailable" };

interface Options {
  apiOrigin?: string;
  fetch?: typeof fetch;
  /** The visitor's X-Forwarded-For, for the API's per-address limit. */
  forwardedFor?: string | null;
}

// As the private gateway does: the API believes it only when
// API_TRUSTED_PROXY_HOPS says so.
const visitor = ({ forwardedFor }: Options) =>
  forwardedFor ? { headers: { "X-Forwarded-For": forwardedFor } } : {};

const first = (value: string | string[] | undefined) =>
  (Array.isArray(value) ? value[0] : value)?.trim() || undefined;

export function parseStationFilters(
  params: SearchParams,
): ChargerListQuery | null {
  const parsed = ChargerListQuery.safeParse({
    city: first(params.city),
    connector: first(params.connector),
    minKw: first(params.minKw),
  });
  return parsed.success ? parsed.data : null;
}

function client(options: Options) {
  const origin = options.apiOrigin ?? process.env.API_BASE_URL;
  if (!origin) {
    logError("web.api_not_configured", "charging");
    return null;
  }
  return createEvoneClient({
    origin,
    ...(options.fetch ? { fetch: options.fetch } : {}),
  });
}

const failed = () => {
  logError("web.api_request_failed", "charging");
  return { kind: "unavailable" } as const;
};

export async function loadStations(
  params: SearchParams,
  options: Options = {},
): Promise<StationsResult> {
  const filters = parseStationFilters(params);
  if (!filters) return { kind: "invalid-filters" };
  const api = client(options);
  if (!api) return { kind: "unavailable" };
  try {
    const res = await api.GET("/charging/stations", {
      params: { query: filters },
      cache: "no-store",
      ...visitor(options),
    });
    if (res.response.status === 400) return { kind: "invalid-filters" };
    if (!res.data) return { kind: "unavailable" };
    return { kind: "ok", filters, ...res.data.data };
  } catch {
    return failed();
  }
}

export async function loadStation(
  id: string,
  options: Options = {},
): Promise<StationResult> {
  if (!ChargerStationParams.safeParse({ id }).success)
    return { kind: "not-found" };
  const api = client(options);
  if (!api) return { kind: "unavailable" };
  try {
    const res = await api.GET("/charging/stations/{id}", {
      params: { path: { id } },
      cache: "no-store",
      ...visitor(options),
    });
    if (res.response.status === 404) return { kind: "not-found" };
    if (!res.data) return { kind: "unavailable" };
    return { kind: "ok", station: res.data.data };
  } catch {
    return failed();
  }
}
