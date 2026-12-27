import { createDbClient } from "@evone/db";
import { reactivateAccount, suspendAccount } from "./accounts.js";

// Usage: pnpm --filter @evone/api account:suspend|account:reactivate <email>
const args = process.argv.slice(2);
const reactivate = args[0] === "--reactivate";
const [email] = reactivate ? args.slice(1) : args;
const url = process.env.DATABASE_URL;
if (!email || !url) {
  console.error(
    `Usage: account:${reactivate ? "reactivate" : "suspend"} <email> (needs DATABASE_URL)`,
  );
  process.exit(1);
}
const db = createDbClient(url);
try {
  const change = reactivate ? reactivateAccount : suspendAccount;
  const { userId, changed } = await change(db, email);
  const state = reactivate ? "active" : "suspended";
  console.log(
    changed
      ? `User ${userId} is now ${state}`
      : `User ${userId} was already ${state}; nothing changed`,
  );
} catch (error) {
  console.error(
    error instanceof Error ? error.message : "Account change failed",
  );
  process.exitCode = 1;
} finally {
  await db.$disconnect();
}
