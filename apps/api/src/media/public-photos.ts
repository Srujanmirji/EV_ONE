import type { ApiConfig } from "../config/env.js";

/**
 * Which visible records may serve photo bytes. A real bucket serves whatever
 * the public repositories already show; the local fixture serves demo rows only,
 * outside production and only when opted in.
 */
export type PhotoPolicy = "all" | "demo" | "none";

export function photoPolicy(config: ApiConfig): PhotoPolicy {
  if (config.media.mode === "r2") return "all";
  return config.media.mode === "r2-local" &&
    config.media.listingPreviews &&
    config.NODE_ENV !== "production"
    ? "demo"
    : "none";
}

export const previewAssetSelect = {
  id: true,
  status: true,
  objectKey: true,
} as const;

/** The sanitized object of a READY asset, never a quarantined original. */
export function previewKey(asset: {
  id: string;
  status: string;
  objectKey: string | null;
}) {
  if (asset.status !== "READY" || !asset.objectKey) return null;
  const prefix = `ready/${asset.id}/`;
  return asset.objectKey.startsWith(prefix) &&
    /^[a-f0-9-]{36}\.webp$/.test(asset.objectKey.slice(prefix.length))
    ? asset.objectKey
    : null;
}
