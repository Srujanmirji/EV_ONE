import { authEnabled } from "../auth/local-email";

export function sellEnabled(
  env: Record<string, string | undefined> = process.env,
) {
  return env.LOCAL_SELL_ENABLED === "true" && authEnabled(env);
}
