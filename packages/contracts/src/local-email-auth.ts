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
