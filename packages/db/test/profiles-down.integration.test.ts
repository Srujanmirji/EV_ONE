import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import pg from "pg";
import { expect, it } from "vitest";

const url = process.env.DATABASE_URL;
if (!url)
  throw new Error("Profile tests require a migrated disposable DATABASE_URL");
const down = readFileSync(
  new URL(
    "../prisma/migrations/20261228090000_profiles/down.sql",
    import.meta.url,
  ),
  "utf8",
);

/** Everything, the DROP included, is rolled back. */
async function rolledBack(work: (client: pg.Client) => Promise<void>) {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    await client.query("BEGIN");
    await work(client);
  } finally {
    await client.query("ROLLBACK");
    await client.end();
  }
}

it("rolls profiles back only while nobody has saved a name", async () => {
  await rolledBack(async (client) => {
    const id = randomUUID();
    await client.query(
      `INSERT INTO users (id, auth_issuer, auth_provider_id, status, updated_at)
       VALUES ($1, 'https://profiles-down.example.test', $2, 'ACTIVE', now())`,
      [id, `synthetic-${id}`],
    );
    await client.query(
      "INSERT INTO profiles (user_id, display_name, updated_at) VALUES ($1, 'DEMO Name', now())",
      [id],
    );
    await expect(client.query(down)).rejects.toThrow("forward repair");
  });
  await rolledBack(async (client) => {
    await client.query("DELETE FROM profiles");
    await client.query(down);
  });
});
