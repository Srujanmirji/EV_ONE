import { authEnabled } from "../auth/local-email";
import { optedIn } from "../features";

type Env = Record<string, string | undefined>;

export function chargingEnabled(env: Env = process.env) {
  return optedIn("CHARGING_ENABLED", env);
}

export function chargingAdminEnabled(env: Env = process.env) {
  return chargingEnabled(env) && authEnabled(env);
}
