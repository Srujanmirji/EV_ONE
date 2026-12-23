import { authEnabled } from "../auth-spike/local-email";

export function deletionAdminEnabled(
  env: Record<string, string | undefined> = process.env,
) {
  return env.DELETION_ADMIN_ENABLED === "true" && authEnabled(env);
}
