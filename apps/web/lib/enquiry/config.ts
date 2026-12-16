import { localEmailEnabled } from "../auth-spike/local-email";

export function enquiriesEnabled(
  env: Record<string, string | undefined> = process.env,
) {
  return env.ENQUIRIES_ENABLED === "true" && localEmailEnabled(env);
}
