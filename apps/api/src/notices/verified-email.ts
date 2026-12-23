import type { DbClient } from "@evone/db";
import { EMAIL_AUTH_ISSUER } from "../identity/email-auth.js";

/** The sign-in email of an account, or null if none is verified. */
export async function verifiedEmail(
  db: Pick<DbClient, "authUser">,
  account: { authIssuer: string; authProviderId: string },
) {
  if (account.authIssuer !== EMAIL_AUTH_ISSUER) return null;
  const user = await db.authUser.findFirst({
    where: { id: account.authProviderId, emailVerified: true },
    select: { email: true },
  });
  return user?.email ?? null;
}
