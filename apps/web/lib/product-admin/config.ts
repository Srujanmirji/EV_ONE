import { localEmailEnabled } from "../auth-spike/local-email";

export function productAdminEnabled(
  env: Record<string, string | undefined> = process.env,
) {
  return env.PRODUCT_ADMIN_ENABLED === "true" && localEmailEnabled(env);
}
