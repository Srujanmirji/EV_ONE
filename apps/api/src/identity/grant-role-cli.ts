import { createDbClient } from "@evone/db";
import { GRANTABLE_ROLES, grantRole, revokeRole } from "./accounts.js";

// Usage: pnpm --filter @evone/api role:grant|role:revoke <email> <EDITOR|MODERATOR|ADMIN>
const args = process.argv.slice(2);
const revoke = args[0] === "--revoke";
const [email, name] = revoke ? args.slice(1) : args;
const role = GRANTABLE_ROLES.find((value) => value === name);
const url = process.env.DATABASE_URL;
if (!email || !role || !url) {
  console.error(
    `Usage: role:${revoke ? "revoke" : "grant"} <email> <${GRANTABLE_ROLES.join("|")}> (needs DATABASE_URL)`,
  );
  process.exit(1);
}
const db = createDbClient(url);
try {
  const userId = await (revoke ? revokeRole : grantRole)(db, email, role);
  console.log(
    `${revoke ? "Revoked" : "Granted"} ${role} ${revoke ? "from" : "to"} user ${userId}`,
  );
} catch (error) {
  console.error(error instanceof Error ? error.message : "Role change failed");
  process.exitCode = 1;
} finally {
  await db.$disconnect();
}
