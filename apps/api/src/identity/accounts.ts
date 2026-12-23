import type { DbClient } from "@evone/db";

export const EVONE_EMAIL_SPIKE_ISSUER = "urn:evone:local-email-spike";
export const GRANTABLE_ROLES = ["EDITOR", "MODERATOR", "ADMIN"] as const;

const identityKey = (subject: string) => ({
  authIssuer_authProviderId: {
    authIssuer: EVONE_EMAIL_SPIKE_ISSUER,
    authProviderId: subject,
  },
});

/**
 * Creates the app account and its USER grant for a new identity. An existing
 * account is left alone: never reactivated, no removed grant restored.
 */
export async function provisionAccount(db: DbClient, subject: string) {
  const where = identityKey(subject);
  if (await db.user.findUnique({ where, select: { id: true } })) return;
  try {
    await db.user.create({
      data: {
        ...where.authIssuer_authProviderId,
        status: "ACTIVE",
        roles: { create: { role: "USER", scopeType: "GLOBAL" } },
      },
    });
  } catch (error) {
    // A concurrent first sign-in may have created it.
    if (!(await db.user.findUnique({ where, select: { id: true } })))
      throw error;
  }
}

/** Operator action only (see grant-role-cli). There is no HTTP route to this. */
export async function grantRole(
  db: DbClient,
  email: string,
  role: (typeof GRANTABLE_ROLES)[number],
) {
  if (!GRANTABLE_ROLES.includes(role)) throw new Error("Role not grantable");
  const identity = await db.authSpikeUser.findUnique({
    where: { email: email.trim().toLowerCase() },
  });
  const user = identity?.emailVerified
    ? await db.user.findUnique({ where: identityKey(identity.id) })
    : null;
  if (user?.status !== "ACTIVE")
    throw new Error(
      "No active account for that email. They must sign in first",
    );
  const grant = await db.roleAssignment.findFirst({
    where: { userId: user.id, role, scopeId: null },
  });
  if (grant)
    await db.roleAssignment.update({
      where: { id: grant.id },
      data: { active: true, expiresAt: null },
    });
  else
    await db.roleAssignment.create({
      data: { userId: user.id, role, scopeType: "GLOBAL" },
    });
  return user.id;
}
