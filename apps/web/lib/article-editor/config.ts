import { localEmailEnabled } from "../auth-spike/local-email";

export function articleEditorEnabled(
  env: Record<string, string | undefined> = process.env,
) {
  return env.ARTICLE_EDITOR_ENABLED === "true" && localEmailEnabled(env);
}
