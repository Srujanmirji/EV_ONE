import { localEmailEnabled } from "../auth-spike/local-email";

export function accountEnabled(
  env: Record<string, string | undefined> = process.env,
) {
  return env.ACCOUNT_ENABLED === "true" && localEmailEnabled(env);
}
