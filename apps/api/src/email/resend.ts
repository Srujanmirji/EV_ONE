import { z } from "zod";

/** No spaces or newlines: fetch quotes a bad header value in its error. */
export const resendApiKey = z.string().regex(/^[\x21-\x7e]{1,256}$/);

/** Below the web server's 14 s limit on asking for a sign-in code. */
const TIMEOUT_MS = 8000;

export interface ResendConfig {
  apiKey: string;
  from: string;
}
export interface Mail {
  to: string;
  subject: string;
  text: string;
  /** Resend drops a repeat of a key it has already sent, for 24 hours. */
  idempotencyKey?: string;
}

/**
 * Resend's HTTPS API, for hosts that block outbound SMTP. One attempt: callers
 * own retries. https://resend.com/docs/api-reference/emails/send-email
 */
export function resendMailer(
  { apiKey, from }: ResendConfig,
  request: typeof fetch = fetch,
) {
  return async ({ to, subject, text, idempotencyKey }: Mail) => {
    try {
      const response = await request("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          authorization: `Bearer ${apiKey}`,
          "content-type": "application/json",
          // Resend answers 403 to requests without one.
          "user-agent": "evone-api",
          ...(idempotencyKey ? { "idempotency-key": idempotencyKey } : {}),
        },
        body: JSON.stringify({ from, to: [to], subject, text }),
        redirect: "error",
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!response.ok) {
        await response.body?.cancel();
        throw new Error();
      }
      z.object({ id: z.string().min(1) }).parse(await response.json());
    } catch {
      // Resend's errors quote addresses; this one is safe to log or store.
      throw new Error("Email delivery is unavailable");
    }
  };
}
