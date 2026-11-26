import { LOCAL_EMAIL_ORIGIN } from "@evone/contracts";
import { localEmailEnabled } from "../auth-spike/local-email";
import { authSpikeConfig } from "../auth-spike/config";
export function sellConfig(
  env: Record<string, string | undefined> = process.env,
) {
  if (env.LOCAL_SELL_ENABLED !== "true") return { kind: "disabled" as const };
  if (localEmailEnabled(env))
    return { kind: "evone" as const, config: { origin: LOCAL_EMAIL_ORIGIN } };
  return authSpikeConfig(env);
}
