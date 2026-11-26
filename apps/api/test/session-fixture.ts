import { randomBytes, randomUUID } from "node:crypto";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { EVONE_SESSION_COOKIE, LOCAL_EMAIL_ORIGIN } from "@evone/contracts";
import type { DbClient } from "@evone/db";
import { makeSignature } from "better-auth/crypto";

export { EVONE_EMAIL_SPIKE_ISSUER as sessionIssuer } from "../src/identity/local-email-spike.js";

export const sessionEnv = {
  NODE_ENV: "development",
  LOCAL_EMAIL_AUTH_ENABLED: "true",
  LOCAL_EMAIL_AUTH_SECRET: randomBytes(32).toString("base64url"),
  LOCAL_EMAIL_AUTH_INBOX: join(tmpdir(), "evone-unused-test-inbox"),
};

const cookies = new Map<string, string>();

/** Seeds only disposable test accounts. OTP issuance is covered by the real HTTP tests. */
export async function seedSessions(db: DbClient, ...subjects: string[]) {
  for (const id of subjects) {
    if (cookies.has(id)) continue;
    const token = randomBytes(32).toString("base64url");
    const signature = await makeSignature(
      token,
      sessionEnv.LOCAL_EMAIL_AUTH_SECRET,
    );
    await db.authSpikeUser.create({
      data: {
        id,
        name: "Synthetic EVONE session",
        email: `${randomUUID()}@example.test`,
        emailVerified: true,
        sessions: {
          create: {
            id: randomUUID(),
            token,
            expiresAt: new Date(Date.now() + 60 * 60_000),
          },
        },
      },
    });
    cookies.set(
      id,
      `${EVONE_SESSION_COOKIE}=${encodeURIComponent(`${token}.${signature}`)}`,
    );
  }
}

export function sessionHeaders(subject: string) {
  const cookie = cookies.get(subject);
  if (!cookie) throw new Error("The synthetic session must be seeded first");
  return { Cookie: cookie, Origin: LOCAL_EMAIL_ORIGIN };
}
