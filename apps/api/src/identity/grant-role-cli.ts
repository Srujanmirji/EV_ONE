import { createDbClient } from "@evone/db";
import { GRANTABLE_ROLES, grantRole } from "./accounts.js";

// Usage: pnpm --filter @evone/api role:grant <email> <EDITOR|MODERATOR|ADMIN>
const [email, name] = process.argv.slice(2);
const role = GRANTABLE_ROLES.find((value) => value === name);
const url = process.env.DATABASE_URL;
if (!email || !role || !url) {
  console.error(
    `Usage: role:grant <email> <${GRANTABLE_ROLES.join("|")}> (needs DATABASE_URL)`,
  );
  process.exit(1);
}
const db = createDbClient(url);
try {
  const userId = await grantRole(db, email, role);
  console.log(`Granted ${role} to user ${userId}`);
} catch (error) {
  console.error(error instanceof Error ? error.message : "Grant failed");
  process.exitCode = 1;
} finally {
  await db.$disconnect();
}
