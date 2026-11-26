import { LOCAL_EMAIL_ORIGIN } from "@evone/contracts";
import { localEmailEnabled } from "../auth-spike/local-email";
import { authSpikeConfig } from "../auth-spike/config";
export function catalogueEditorConfig(
  env: Record<string, string | undefined> = process.env,
) {
  if (env.CATALOGUE_EDITOR_ENABLED !== "true")
    return { kind: "disabled" as const };
  if (localEmailEnabled(env))
    return { kind: "evone" as const, config: { origin: LOCAL_EMAIL_ORIGIN } };
  return authSpikeConfig(env);
}
