import { randomUUID } from "node:crypto";
import type { INestApplication } from "@nestjs/common";
import type { Queue } from "bullmq";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  AdminChargerReportListResponse,
  ChargerListResponse,
  ChargerReportResponse,
} from "@evone/contracts";
import { redisRateLimitStore } from "../src/common/rate-limit.js";
import { loadConfig } from "../src/config/env.js";
import { API_PREFIX, createApp } from "../src/create-app.js";
import { createFoundationQueue } from "../src/queue/foundation.js";
import {
  seedSessions,
  sessionEnv,
  sessionHeaders,
  sessionIssuer,
} from "./session-fixture.js";
import { databaseUrl, db, run } from "./support.js";

const redisUrl = process.env.REDIS_URL ?? "redis://127.0.0.1:6379";
const apps: INestApplication[] = [];
let queue: Queue;
const subject = (name: string) => `charging_${run}_${name}`;
const users = {
  driver: "USER",
  limited: "USER",
  admin: "ADMIN",
  moderator: "MODERATOR",
  stranger: null,
} as const;

async function start(env: Record<string, string>, limit = false) {
  const app = await createApp({
    db,
    ...(limit
      ? {
          rateLimit: {
            store: redisRateLimitStore(queue, `evone:test:${randomUUID()}:`),
          },
        }
      : {}),
    config: loadConfig({
      ...sessionEnv,
      ...env,
      DATABASE_URL: databaseUrl,
      REDIS_URL: redisUrl,
    }),
  });
  apps.push(app);
  await app.listen(0, "127.0.0.1");
  const base = `${await app.getUrl()}/${API_PREFIX}`;
  return (path: string, who?: keyof typeof users, body?: unknown) =>
    fetch(`${base}${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: {
        ...(who ? sessionHeaders(subject(who)) : {}),
        "Content-Type": "application/json",
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
}

let call: Awaited<ReturnType<typeof start>>;
const report = "/charging/stations/demo-harbour/reports";
const queuePath = "/admin/charger-reports";
const broken = { category: "NOT_WORKING" };

beforeAll(async () => {
  queue = createFoundationQueue(redisUrl);
  await seedSessions(db, ...Object.keys(users).map(subject));
  for (const [name, role] of Object.entries(users))
    await db.user.create({
      data: {
        authIssuer: sessionIssuer,
        authProviderId: subject(name),
        status: "ACTIVE",
        ...(role ? { roles: { create: { role, scopeType: "GLOBAL" } } } : {}),
      },
    });
  call = await start({ CHARGING_ENABLED: "true" });
});

afterAll(async () => {
  for (const app of apps) await app.close();
  await queue.close();
  await db.chargerReport.deleteMany({
    where: { reporter: { authProviderId: { startsWith: `charging_${run}` } } },
  });
  await db.$disconnect();
});

const ids = async (query: string) =>
  ChargerListResponse.parse(
    await (await call(`/charging/stations${query}`)).json(),
  ).data.stations.map((s) => s.id);

describe("stations", () => {
  it("lists without sign-in, with unknown availability kept unknown", async () => {
    const response = await call("/charging/stations");
    expect(response.headers.get("cache-control")).toBe("no-store");
    const { data } = ChargerListResponse.parse(await response.json());
    expect(data.stations.map((s) => s.availability.status)).toEqual([
      "AVAILABLE",
      "UNKNOWN",
      "UNKNOWN",
    ]);
  });

  it("filters by city, and by connector and power on one plug", async () => {
    expect(await ids("?city=town")).toEqual(["demo-highway"]);
    expect(await ids("?connector=CCS2&minKw=100")).toEqual(["demo-highway"]);
    // demo-harbour has Type 2 and a 60 kW plug, but not 60 kW on Type 2.
    expect(await ids("?connector=TYPE2_AC&minKw=60")).toEqual([]);
    expect((await call("/charging/stations?minKw=fast")).status).toBe(400);
    expect((await call("/charging/stations/demo-nowhere")).status).toBe(404);
  });

  it("is off unless asked for", async () => {
    const off = await start({});
    expect((await off("/charging/stations")).status).toBe(404);
    expect((await off(report, "driver", broken)).status).toBe(404);
    expect((await off(queuePath, "admin")).status).toBe(404);
  });

  it("never serves DEMO stations in production", async () => {
    const live = await start({
      NODE_ENV: "production",
      LOCAL_EMAIL_AUTH_ENABLED: "false",
      CHARGING_ENABLED: "true",
    });
    for (const path of [
      "/charging/stations",
      "/charging/stations/demo-harbour",
    ]) {
      const response = await live(path);
      expect(response.status).toBe(503);
      expect(await response.text()).not.toContain("DEMO");
    }
  });
});

describe("error reports", () => {
  it("needs sign-in, a grant, a known station and a valid body", async () => {
    expect((await call(report, undefined, broken)).status).toBe(401);
    expect((await call(report, "stranger", broken)).status).toBe(403);
    expect(
      (await call("/charging/stations/no-such/reports", "driver", broken))
        .status,
    ).toBe(404);
    expect((await call(report, "driver", { category: "OTHER" })).status).toBe(
      400,
    );
    expect(
      (await call(report, "driver", { ...broken, note: "x".repeat(501) }))
        .status,
    ).toBe(400);
  });

  it("stores one open report per person and station", async () => {
    const stored = await call(report, "driver", broken);
    expect(stored.status).toBe(200);
    ChargerReportResponse.parse(await stored.json());
    expect((await call(report, "driver", broken)).status).toBe(409);
  });

  it("limits how many one person can send", async () => {
    const limited = await start({ CHARGING_ENABLED: "true" }, true);
    await expect.poll(() => queue.getBackend().connection.status).toBe("ready");
    const statuses = [];
    for (let i = 0; i < 6; i++)
      statuses.push((await limited(report, "limited", broken)).status);
    expect(statuses).toEqual([200, 409, 409, 409, 409, 429]);
  });

  it("skips nothing when the cursor report leaves the queue", async () => {
    const people: string[] = [];
    const ids: string[] = [];
    try {
      // Older than any other report, so these lead the open queue.
      for (let n = 0; n < 22; n++) {
        const row = await db.chargerReport.create({
          data: {
            provider: "demo",
            stationId: "demo-harbour",
            category: "NOT_WORKING",
            createdAt: new Date(Date.UTC(1990, 0, 1, 0, n)),
            reporter: {
              create: {
                authIssuer: sessionIssuer,
                authProviderId: subject(`paged${n}`),
                status: "ACTIVE",
              },
            },
          },
        });
        ids.push(row.id);
        people.push(row.reporterId);
      }
      const page = async (query = "") =>
        AdminChargerReportListResponse.parse(
          await (await call(`${queuePath}${query}`, "moderator")).json(),
        ).data;
      const first = await page();
      expect(first.items.map((row) => row.id)).toEqual(ids.slice(0, 20));
      await call(`${queuePath}/${ids[19]}/status`, "admin", {
        status: "RESOLVED",
      });
      const second = await page(`?cursor=${first.nextCursor}`);
      expect(second.items.slice(0, 2).map((row) => row.id)).toEqual(
        ids.slice(20),
      );
    } finally {
      await db.chargerReport.deleteMany({ where: { id: { in: ids } } });
      await db.user.deleteMany({ where: { id: { in: people } } });
    }
  });

  it("lets only admins and moderators see and close them", async () => {
    expect((await call(queuePath)).status).toBe(401);
    expect((await call(queuePath, "driver")).status).toBe(403);
    const list = AdminChargerReportListResponse.parse(
      await (await call(queuePath, "moderator")).json(),
    ).data.items;
    const mine = await db.chargerReport.findFirstOrThrow({
      where: { reporter: { authProviderId: subject("driver") } },
    });
    const item = list.find((r) => r.id === mine.id);
    expect(item?.stationName).toContain("DEMO Harbour");
    expect(JSON.stringify(item)).not.toContain(mine.reporterId);

    const path = `${queuePath}/${mine.id}/status`;
    const resolve = { status: "RESOLVED" };
    expect((await call(path, "driver", resolve)).status).toBe(403);
    expect((await call(path, "admin", { status: "OPEN" })).status).toBe(400);
    expect((await call(path, "admin", resolve)).status).toBe(200);
    expect((await call(path, "admin", resolve)).status).toBe(409);
    expect(
      (await call(`${queuePath}/${randomUUID()}/status`, "admin", resolve))
        .status,
    ).toBe(404);
    // A closed report no longer blocks a new one.
    expect((await call(report, "driver", broken)).status).toBe(200);
  });
});
