import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "./generated/client.js";

export { Prisma, PrismaClient } from "./generated/client.js";
export type DbClient = PrismaClient;

/**
 * Creates the Prisma client over the node-postgres driver adapter
 * (required by Prisma 7). Callers own the lifecycle and must `$disconnect()`.
 */
export function createDbClient(connectionString: string): DbClient {
  return new PrismaClient({
    adapter: new PrismaPg({
      connectionString,
      // The adapter sends timestamps as UTC without an offset, so a session in
      // any other time zone would store every timestamptz shifted.
      // pg-pool awaits this before handing the connection out; @types/pg says void.
      // eslint-disable-next-line @typescript-eslint/no-misused-promises
      onConnect: async (client) => {
        await client.query("SET TIME ZONE 'UTC'");
      },
    }),
  });
}

/** Resolves when the database answers a trivial query; rejects otherwise. */
export async function pingDatabase(db: DbClient): Promise<void> {
  await db.$queryRaw`SELECT 1`;
}

export { seedDemoCatalogue, DEMO_REVIEWER_ID } from "./seed-demo.js";
