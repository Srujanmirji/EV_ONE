import { localEmailEnabled } from "../auth-spike/local-email";

export function catalogueEditorEnabled(
  env: Record<string, string | undefined> = process.env,
) {
  return env.CATALOGUE_EDITOR_ENABLED === "true" && localEmailEnabled(env);
}
