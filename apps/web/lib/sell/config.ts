import { localEmailEnabled } from "../auth-spike/local-email";

export function sellEnabled(
  env: Record<string, string | undefined> = process.env,
) {
  return env.LOCAL_SELL_ENABLED === "true" && localEmailEnabled(env);
}
