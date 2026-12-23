import { authEnabled } from "../auth-spike/local-email";

export function productAdminEnabled(
  env: Record<string, string | undefined> = process.env,
) {
  return env.PRODUCT_ADMIN_ENABLED === "true" && authEnabled(env);
}
