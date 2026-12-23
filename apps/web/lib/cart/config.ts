import { authEnabled } from "../auth/local-email";

export function cartEnabled(
  env: Record<string, string | undefined> = process.env,
) {
  return env.CART_ENABLED === "true" && authEnabled(env);
}
