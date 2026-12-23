/** Development-only gateway. These operations are absent from the public OpenAPI. */
export const EVONE_SESSION_COOKIE = "__Secure-evone-email-spike.session_token";
export const LOCAL_EMAIL_ORIGIN = "http://127.0.0.1:3000";
export const LOCAL_EMAIL_API_PATH = "/api/v1/dev/email-auth";
export const LOCAL_EMAIL_OPERATIONS = {
  send: "POST",
  verify: "POST",
  session: "GET",
  "sign-out": "POST",
} as const;

export type LocalEmailOperation = keyof typeof LOCAL_EMAIL_OPERATIONS;

/** Production sign-in: how the web server proves itself and passes the client IP. */
export const AUTH_PROXY_SECRET_HEADER = "x-evone-proxy-secret";
export const AUTH_CLIENT_IP_HEADER = "x-evone-client-ip";

/** The value when it is an exact HTTPS origin (no path or trailing slash). */
export function httpsOrigin(value: string | undefined): string | null {
  if (!value?.startsWith("https://")) return null;
  try {
    return new URL(value).origin === value ? value : null;
  } catch {
    return null;
  }
}
