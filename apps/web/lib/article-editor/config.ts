import { authEnabled } from "../auth/local-email";

export function articleEditorEnabled(
  env: Record<string, string | undefined> = process.env,
) {
  return env.ARTICLE_EDITOR_ENABLED === "true" && authEnabled(env);
}
