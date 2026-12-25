import { authEnabled } from "../auth/local-email";
import { optedIn } from "../features";

export function checkoutEnabled(
  env: Record<string, string | undefined> = process.env,
) {
  return optedIn("CHECKOUT_ENABLED", env) && authEnabled(env);
}
