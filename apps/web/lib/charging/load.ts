import {
  ChargerListQuery,
  type ChargerListResponse,
  ChargerStationParams,
  type ChargerStation,
} from "@evone/contracts";
import { createEvoneClient } from "@evone/sdk";
import type { SearchParams } from "../catalogue";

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
}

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
    console.error("charging: API_BASE_URL is not set");
    return null;
  }
  return createEvoneClient({
    origin,
    ...(options.fetch ? { fetch: options.fetch } : {}),
  });
}

const failed = (error: unknown) => {
  console.error(
    "charging: API request failed",
    error instanceof Error ? error.message : error,
  );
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
    });
    if (res.response.status === 400) return { kind: "invalid-filters" };
    if (!res.data) return { kind: "unavailable" };
    return { kind: "ok", filters, ...res.data.data };
  } catch (error) {
    return failed(error);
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
    });
    if (res.response.status === 404) return { kind: "not-found" };
    if (!res.data) return { kind: "unavailable" };
    return { kind: "ok", station: res.data.data };
  } catch (error) {
    return failed(error);
  }
}
