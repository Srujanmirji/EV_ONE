import { authEnabled } from "../auth/local-email";

export function dealersEnabled(
  env: Record<string, string | undefined> = process.env,
) {
  return env.DEALERS_ENABLED === "true" && authEnabled(env);
}
