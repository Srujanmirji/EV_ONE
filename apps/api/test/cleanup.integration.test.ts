import { randomUUID } from "node:crypto";
import { afterAll, expect, it } from "vitest";
import { createDbClient } from "@evone/db";
import { cleanup, cleanupStorage } from "../src/maintenance/cleanup.js";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is required");
const db = createDbClient(databaseUrl);
const HOUR = 3_600_000;
const run = randomUUID();

afterAll(async () => {
  await db.authRateLimit.deleteMany({ where: { key: { startsWith: run } } });
  await db.mediaAsset.deleteMany({ where: { owner: { authIssuer: run } } });
  await db.user.deleteMany({ where: { authIssuer: run } });
  await db.authUser.deleteMany({ where: { id: run } });
  await db.$disconnect();
});

it("purges only idle limiter rows and abandoned uploads", async () => {
  const limit = (name: string, ageHours: number) =>
    db.authRateLimit.create({
      data: {
        id: randomUUID(),
        key: `${run}:${name}`,
        count: 1,
        lastRequest: BigInt(Date.now() - ageHours * HOUR),
      },
    });
  await limit("idle", 49);
  await limit("live", 25);

  const owner = await db.user.create({
    data: { authIssuer: run, authProviderId: run },
  });
  const asset = async (status: "PENDING" | "REJECTED", ageHours: number) => {
    const createdAt = new Date(Date.now() - ageHours * HOUR);
    const { id } = await db.mediaAsset.create({
      data: {
        ownerId: owner.id,
        contentType: "image/png",
        sizeBytes: 10,
        status,
        createdAt,
        expiresAt: new Date(createdAt.getTime() + 300_000),
      },
    });
    return id;
  };
  const abandoned = await asset("PENDING", 25);
  const stuck = await asset("PENDING", 26);
  const fresh = await asset("PENDING", 23);
  const rejected = await asset("REJECTED", 25);
  const remaining = async () =>
    (
      await db.mediaAsset.findMany({
        where: { ownerId: owner.id },
        select: { id: true },
      })
    )
      .map((row) => row.id)
      .sort();

  // Media off: rows stay.
  await cleanup(db, null);
  expect(await remaining()).toHaveLength(4);
  expect(
    await db.authRateLimit.findMany({
      where: { key: { startsWith: run } },
      select: { key: true },
    }),
  ).toEqual([{ key: `${run}:live` }]);

  const removed: string[] = [];
  await cleanup(db, {
    remove: (key) => {
      if (key.endsWith(stuck)) return Promise.reject(new Error("storage down"));
      removed.push(key);
      return Promise.resolve();
    },
  });
  expect(removed).toContain(`quarantine/${owner.id}/${abandoned}`);
  expect(await remaining()).toEqual([stuck, fresh, rejected].sort());
});

it("deletes expired sign-in sessions and keeps live ones", async () => {
  await db.authUser.create({
    data: { id: run, name: "Demo cleanup", email: `${run}@example.test` },
  });
  const session = (name: string, expiresInMs: number) =>
    db.authSession.create({
      data: {
        id: `${run}:${name}`,
        token: `${run}:${name}`,
        userId: run,
        expiresAt: new Date(Date.now() + expiresInMs),
      },
    });
  await session("expired", -60_000);
  await session("live", 60_000);

  await cleanup(db, null);

  expect(
    await db.authSession.findMany({
      where: { userId: run },
      select: { id: true },
    }),
  ).toEqual([{ id: `${run}:live` }]);
});

it("has no storage unless media is configured", () => {
  expect(cleanupStorage({})).toBeNull();
  expect(() => cleanupStorage({ MEDIA_MODE: "r2" })).toThrow("MEDIA_BUCKET");
  let caught: unknown;
  try {
    cleanupStorage({ MEDIA_MODE: "private-value" });
  } catch (error) {
    caught = error;
  }
  expect(caught).toMatchObject({ invalidKeys: ["MEDIA_MODE"] });
});
