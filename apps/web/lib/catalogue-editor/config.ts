import { authEnabled } from "../auth/local-email";

export function catalogueEditorEnabled(
  env: Record<string, string | undefined> = process.env,
) {
  return env.CATALOGUE_EDITOR_ENABLED === "true" && authEnabled(env);
}
