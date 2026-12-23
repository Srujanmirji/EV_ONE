import type { DbClient } from "@evone/db";
import { EVONE_EMAIL_SPIKE_ISSUER } from "../identity/local-email-spike.js";

/** The sign-in email of an account, or null if none is verified. */
export async function verifiedEmail(
  db: Pick<DbClient, "authSpikeUser">,
  account: { authIssuer: string; authProviderId: string },
) {
  if (account.authIssuer !== EVONE_EMAIL_SPIKE_ISSUER) return null;
  const user = await db.authSpikeUser.findFirst({
    where: { id: account.authProviderId, emailVerified: true },
    select: { email: true },
  });
  return user?.email ?? null;
}
