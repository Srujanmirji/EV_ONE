import { PublicProfileParams } from "@evone/contracts";
import { createEvoneClient } from "@evone/sdk";
import { cache } from "react";
import type { DetailResult } from "./catalogue";
import { logError } from "./log";

async function load<T>(
  id: string,
  get: (
    api: ReturnType<typeof createEvoneClient>,
  ) => Promise<{ data?: { data: T }; response: Response }>,
): Promise<DetailResult<T>> {
  if (!PublicProfileParams.safeParse({ id }).success)
    return { kind: "not-found" };
  const origin = process.env.API_BASE_URL;
  if (!origin) {
    logError("web.api_not_configured", "profiles");
    return { kind: "unavailable" };
  }
  try {
    const res = await get(createEvoneClient({ origin }));
    if (res.response.status === 404) return { kind: "not-found" };
    return res.data
      ? { kind: "ok", data: res.data.data }
      : { kind: "unavailable" };
  } catch {
    return { kind: "unavailable" };
  }
}

export const readSellerProfile = cache((id: string) =>
  load(id, (api) => api.GET("/sellers/{id}", { params: { path: { id } } })),
);
export const readDealerProfile = cache((id: string) =>
  load(id, (api) => api.GET("/dealers/{id}", { params: { path: { id } } })),
);
