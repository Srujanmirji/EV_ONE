import { authEnabled } from "../auth-spike/local-email";

export function cartEnabled(
  env: Record<string, string | undefined> = process.env,
) {
  return env.CART_ENABLED === "true" && authEnabled(env);
}
