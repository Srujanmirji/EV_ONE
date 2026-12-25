import { createDbClient } from "@evone/db";

// Usage: DATABASE_URL=... pnpm --filter @evone/api finance:demo-partner
// Creates the one synthetic partner for local testing. There is no real one.
const url = process.env.DATABASE_URL;
if (!url || process.env.NODE_ENV === "production") {
  console.error("Needs DATABASE_URL, and refuses NODE_ENV=production.");
  process.exit(1);
}
const db = createDbClient(url);
try {
  const name = "DEMO partner (not a real company)";
  if (!(await db.financePartner.count({ where: { name, adapter: "fake" } })))
    await db.financePartner.create({
      data: {
        name,
        adapter: "fake",
        purposes: ["LOAN", "INSURANCE"],
        status: "APPROVED",
      },
    });
  console.log(`${name} is ready.`);
} finally {
  await db.$disconnect();
}
