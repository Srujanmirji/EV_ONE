import { localEmailEnabled } from "../auth-spike/local-email";

export function listingReviewEnabled(
  env: Record<string, string | undefined> = process.env,
) {
  return env.LISTING_REVIEW_ENABLED === "true" && localEmailEnabled(env);
}
