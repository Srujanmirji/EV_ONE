import { authEnabled } from "../auth-spike/local-email";

export function verificationAdminEnabled(
  env: Record<string, string | undefined> = process.env,
) {
  return env.VERIFICATION_ADMIN_ENABLED === "true" && authEnabled(env);
}
