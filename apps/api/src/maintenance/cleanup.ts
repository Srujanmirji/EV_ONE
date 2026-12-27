import type { DbClient } from "@evone/db";
import type { PaymentProvider } from "../checkout/provider.js";
import { expireOrders } from "../checkout/transitions.js";
import type { ApiConfig } from "../config/env.js";
import { mediaEnvSchema } from "../media/config.js";
import { MediaStorage } from "../media/storage.js";
import { reportError } from "../observability/telemetry.js";
import { SettingsError } from "../queue/config.js";

export const CLEANUP_EVENT = "cleanup.v1";
export const CLEANUP_EVERY_MS = 3_600_000;
const HOUR_MS = 3_600_000;
/** Twice the longest window in auth_rate_limits (a day), so none is live. */
const RATE_LIMIT_ROW_MS = 48 * HOUR_MS;
/** Upload URLs and completion both end after five minutes. */
const ABANDONED_UPLOAD_MS = 24 * HOUR_MS;
/** A quote holds a name, phone and address, so a stale one is not kept. */
const STALE_QUOTE_MS = 24 * HOUR_MS;
const BATCH = 100;

type Storage = Pick<MediaStorage, "remove">;

/** Null when media is off: rows stay, so no stored object is ever orphaned. */
export function cleanupStorage(env: NodeJS.ProcessEnv): MediaStorage | null {
  const media = mediaEnvSchema.safeParse({
    ...env,
    MEDIA_MODE: env.MEDIA_MODE ?? "disabled",
    NODE_ENV: env.NODE_ENV ?? "development",
    API_HOST: env.API_HOST ?? "127.0.0.1",
  });
  if (!media.success) throw new SettingsError("media", media.error.issues);
  return media.data.mode === "disabled"
    ? null
    : new MediaStorage({ media: media.data } as ApiConfig);
}

export async function cleanup(
  db: DbClient,
  storage: Storage | null,
  payments: PaymentProvider | null = null,
) {
  const now = Date.now();
  const limits = await db.authRateLimit.deleteMany({
    where: { lastRequest: { lt: BigInt(now - RATE_LIMIT_ROW_MS) } },
  });
  // An expired sign-in no longer works; its row still holds an IP and agent.
  const sessions = await db.authSession.deleteMany({
    where: { expiresAt: { lt: new Date(now) } },
  });
  // Lines go with their quote. First, so a slow provider cannot delay it.
  const quotes = await db.order.deleteMany({
    where: {
      status: "QUOTED",
      expiresAt: { lt: new Date(now - STALE_QUOTE_MS) },
    },
  });
  // Harmless with checkout off: there are no orders to find.
  const orders = await expireOrders(db, new Date(now), payments);
  let uploads = 0;
  if (storage) {
    // PENDING only: a READY or REJECTED asset was completed.
    // ponytail: oldest first, so 100 undeletable objects would stall the rest.
    const abandoned = await db.mediaAsset.findMany({
      where: {
        status: "PENDING",
        createdAt: { lt: new Date(now - ABANDONED_UPLOAD_MS) },
        listingMedia: { none: {} },
      },
      orderBy: { createdAt: "asc" },
      take: BATCH,
      select: { id: true, ownerId: true },
    });
    for (const { id, ownerId } of abandoned) {
      try {
        // Object first: if this fails the row stays and the next run retries.
        await storage.remove(`quarantine/${ownerId}/${id}`);
        uploads += (
          await db.mediaAsset.deleteMany({ where: { id, status: "PENDING" } })
        ).count;
      } catch {
        reportError("cleanup.failed");
      }
    }
  }
  return {
    rateLimits: limits.count,
    sessions: sessions.count,
    uploads,
    quotes: quotes.count,
    orders,
  };
}
