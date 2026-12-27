import { randomUUID } from "node:crypto";
import type { DbClient } from "@evone/db";

export const EMAIL_AUTH_ISSUER = "urn:evone:email";
export const GRANTABLE_ROLES = ["EDITOR", "MODERATOR", "ADMIN"] as const;

const identityKey = (subject: string) => ({
  authIssuer_authProviderId: {
    authIssuer: EMAIL_AUTH_ISSUER,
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

type GrantableRole = (typeof GRANTABLE_ROLES)[number];

/** The account behind a sign-in email. Operator role changes start here. */
async function accountByEmail(db: DbClient, email: string) {
  const identity = await db.authUser.findUnique({
    where: { email: email.trim().toLowerCase() },
  });
  return identity?.emailVerified
    ? db.user.findUnique({ where: identityKey(identity.id) })
    : null;
}

/** A change and its audit row commit together. No actor: it is the operator CLI. */
const operatorAudit = (
  userId: string,
  resourceId: string,
  action:
    "ROLE_GRANT" | "ROLE_REVOKE" | "ACCOUNT_SUSPEND" | "ACCOUNT_REACTIVATE",
) => ({
  data: {
    scope: "ACCOUNT" as const,
    scopeId: userId,
    resourceId,
    action,
    outcome: "ALLOWED" as const,
    requestId: randomUUID(),
  },
});

/** Operator action only (see grant-role-cli). There is no HTTP route to this. */
export async function grantRole(
  db: DbClient,
  email: string,
  role: GrantableRole,
) {
  if (!GRANTABLE_ROLES.includes(role)) throw new Error("Role not grantable");
  const user = await accountByEmail(db, email);
  if (user?.status !== "ACTIVE")
    throw new Error(
      "No active account for that email. They must sign in first",
    );
  await db.$transaction(async (tx) => {
    const existing = await tx.roleAssignment.findFirst({
      where: { userId: user.id, role, scopeId: null },
    });
    const grant = existing
      ? await tx.roleAssignment.update({
          where: { id: existing.id },
          data: { active: true, expiresAt: null },
        })
      : await tx.roleAssignment.create({
          data: { userId: user.id, role, scopeType: "GLOBAL" },
        });
    await tx.auditEvent.create(operatorAudit(user.id, grant.id, "ROLE_GRANT"));
  });
  return user.id;
}

/** Operator action only. Works on suspended accounts; the grant row is kept. */
export async function revokeRole(
  db: DbClient,
  email: string,
  role: GrantableRole,
) {
  if (!GRANTABLE_ROLES.includes(role)) throw new Error("Role not revocable");
  const user = await accountByEmail(db, email);
  if (!user) throw new Error("No account for that email");
  await db.$transaction(async (tx) => {
    const grant = await tx.roleAssignment.findFirst({
      where: { userId: user.id, role, scopeId: null, active: true },
    });
    if (!grant) throw new Error(`That account does not hold ${role}`);
    await tx.roleAssignment.update({
      where: { id: grant.id },
      data: { active: false },
    });
    await tx.auditEvent.create(operatorAudit(user.id, grant.id, "ROLE_REVOKE"));
  });
  return user.id;
}

async function setStatus(
  db: DbClient,
  email: string,
  status: "ACTIVE" | "SUSPENDED",
) {
  const user = await accountByEmail(db, email);
  if (!user) throw new Error("No account for that email");
  const suspend = status === "SUSPENDED";
  const changed = await db.$transaction(async (tx) => {
    const { count } = await tx.user.updateMany({
      where: { id: user.id, status: { not: status } },
      data: { status },
    });
    if (!count) return false;
    if (suspend) {
      await tx.authSession.deleteMany({
        where: { userId: user.authProviderId },
      });
      // Codes they handed out would let another account in for a week.
      await tx.dealerInvite.updateMany({
        where: { createdById: user.id, usedAt: null, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
    await tx.auditEvent.create(
      operatorAudit(
        user.id,
        user.id,
        suspend ? "ACCOUNT_SUSPEND" : "ACCOUNT_REACTIVATE",
      ),
    );
    return true;
  });
  return { userId: user.id, changed };
}

/** Operator action only (see suspend-account-cli). Ends every session. */
export const suspendAccount = (db: DbClient, email: string) =>
  setStatus(db, email, "SUSPENDED");

/** Operator action only. Sessions ended by the suspension stay ended. */
export const reactivateAccount = (db: DbClient, email: string) =>
  setStatus(db, email, "ACTIVE");
