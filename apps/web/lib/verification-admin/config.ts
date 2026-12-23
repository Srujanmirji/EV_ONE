import { authEnabled } from "../auth/local-email";

export function verificationAdminEnabled(
  env: Record<string, string | undefined> = process.env,
) {
  return env.VERIFICATION_ADMIN_ENABLED === "true" && authEnabled(env);
}
