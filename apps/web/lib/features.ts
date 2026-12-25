/** Deferred features (decision 2026-12-25): off everywhere unless exactly "true". */
export type OptInFlag =
  | "CHARGING_ENABLED"
  | "CHECKOUT_ENABLED"
  | "FINANCE_LEADS_ENABLED";

export function optedIn(
  flag: OptInFlag,
  env: Record<string, string | undefined> = process.env,
) {
  return env[flag] === "true";
}
