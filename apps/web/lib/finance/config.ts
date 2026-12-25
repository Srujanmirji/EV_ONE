import { authEnabled } from "../auth/local-email";
import { optedIn } from "../features";

/** The estimate and public text. Deferred feature: off unless exactly "true". */
export function financeEnabled(
  env: Record<string, string | undefined> = process.env,
) {
  return optedIn("FINANCE_LEADS_ENABLED", env);
}

/** The request forms and the staff queue also need sign-in. */
export function financeLeadsEnabled(
  env: Record<string, string | undefined> = process.env,
) {
  return financeEnabled(env) && authEnabled(env);
}
