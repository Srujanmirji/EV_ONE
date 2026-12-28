import { auditClaims, reportClaims } from "./audit-claims.js";
import { createDbClient } from "./index.js";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL is not set.");
  process.exit(1);
}
const db = createDbClient(url);
try {
  process.exitCode = reportClaims(await auditClaims(db), (line) =>
    console.log(line),
  );
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await db.$disconnect();
}
