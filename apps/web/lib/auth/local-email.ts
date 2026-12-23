import { httpsOrigin, LOCAL_EMAIL_ORIGIN } from "@evone/contracts";

type Env = Record<string, string | undefined>;

/** The only browser origin sign-in works on, or null when sign-in is off. */
export function authOrigin(env: Env = process.env) {
  if (env.NODE_ENV === "development")
    return env.LOCAL_EMAIL_AUTH_ENABLED === "true" ? LOCAL_EMAIL_ORIGIN : null;
  return env.NODE_ENV === "production" && env.AUTH_ENABLED === "true"
    ? httpsOrigin(env.AUTH_PUBLIC_ORIGIN)
    : null;
}

export function authEnabled(env: Env = process.env) {
  return authOrigin(env) !== null;
}

/** Loopback HTTP in development, HTTPS in production. */
export function authApiOrigin() {
  const value = process.env.API_BASE_URL ?? "";
  const url = URL.parse(value);
  if (!url || url.href !== `${url.origin}/`) return null;
  const allowed =
    process.env.NODE_ENV === "production"
      ? url.protocol === "https:"
      : url.protocol === "http:" && url.hostname === "127.0.0.1";
  return allowed ? url.origin : null;
}
