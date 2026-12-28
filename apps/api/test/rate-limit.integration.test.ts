import { randomUUID } from "node:crypto";
import type { INestApplication } from "@nestjs/common";
import type { Queue } from "bullmq";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ErrorEnvelope } from "@evone/contracts";
import {
  RATE_LIMITS,
  redisRateLimitStore,
  type RateLimitOptions,
} from "../src/common/rate-limit.js";
import { loadConfig } from "../src/config/env.js";
import { API_PREFIX, createApp } from "../src/create-app.js";
import { createFoundationQueue } from "../src/queue/foundation.js";
import {
  seedSessions,
  sessionEnv,
  sessionHeaders,
  sessionIssuer,
} from "./session-fixture.js";
import { db, databaseUrl, run } from "./support.js";

const redisUrl = process.env.REDIS_URL ?? "redis://127.0.0.1:6379";
const subject = (name: string) => `limit_${run}_${name}`;
const apps: INestApplication[] = [];
const queues: Queue[] = [];

async function start(
  url: string,
  limits?: Partial<typeof RATE_LIMITS>,
  env: Record<string, string> = {},
) {
  const queue = createFoundationQueue(url);
  queues.push(queue);
  const rateLimit: RateLimitOptions = {
    // A prefix per app keeps runs and suites from sharing counters.
    store: redisRateLimitStore(queue, `evone:test:${randomUUID()}:`),
    limits: { ...RATE_LIMITS, ...limits },
  };
  const app = await createApp({
    db,
    rateLimit,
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
  const call = (
    method: string,
    path: string,
    who = "a",
    headers: Record<string, string> = {},
  ) =>
    fetch(`${base}${path}`, {
      method,
      headers: {
        ...sessionHeaders(subject(who)),
        "Content-Type": "application/json",
        ...headers,
      },
      ...(method === "GET" ? {} : { body: JSON.stringify({ quantity: 1 }) }),
    });
  if (url === redisUrl)
    await expect.poll(() => queue.getBackend().connection.status).toBe("ready");
  return call;
}

const cartItem = `/cart/items/${randomUUID()}`;

beforeAll(async () => {
  await seedSessions(db, subject("a"), subject("b"));
  for (const name of ["a", "b"])
    await db.user.create({
      data: {
        authIssuer: sessionIssuer,
        authProviderId: subject(name),
        status: "ACTIVE",
        roles: { create: { role: "USER", scopeType: "GLOBAL" } },
      },
    });
});
afterAll(async () => {
  for (const app of apps) await app.close();
  for (const queue of queues) await queue.close();
  await db.$disconnect();
});

describe("write limits", () => {
  it("bounds cart quantity probing per person with 429 and Retry-After", async () => {
    const call = await start(redisUrl);
    for (let i = 0; i < 20; i++)
      expect((await call("PUT", cartItem)).status).toBe(404);
    const res = await call("PUT", cartItem);
    expect(res.status).toBe(429);
    expect(ErrorEnvelope.parse(await res.json()).error.code).toBe(
      "RATE_LIMITED",
    );
    const wait = Number(res.headers.get("retry-after"));
    expect(Number.isInteger(wait) && wait > 0 && wait <= 3600).toBe(true);
    // Another person, reads and removals are not affected.
    expect((await call("PUT", cartItem, "b")).status).toBe(404);
    expect((await call("GET", "/cart")).status).toBe(200);
    expect((await call("DELETE", cartItem)).status).toBe(200);
  });

  it("limits each listed write", async () => {
    const one = [{ by: "user" as const, limit: 1, seconds: 60 }];
    const call = await start(redisUrl, {
      enquiry: one,
      listing: one,
      media: one,
      favourite: one,
      cartRemove: one,
      dataExport: one,
      deletion: one,
      deletionAdmin: one,
      articleDiscard: one,
    });
    const id = randomUUID();
    // Grouped by shared counter: the second call of each pair is refused.
    for (const [first, second] of [
      [`POST /listings/${id}/enquiries`, `POST /listings/${id}/enquiries`],
      ["POST /listings", `POST /listings/${id}/submit`],
      ["POST /media/presign", `POST /media/${id}/complete`],
      ["POST /me/favourites", `DELETE /me/favourites/${id}`],
      [`DELETE ${cartItem}`, `DELETE ${cartItem}`],
      ["GET /me/export", "GET /me/export"],
      ["POST /me/delete-request", "DELETE /me/delete-request"],
      [
        "GET /admin/deletion-requests",
        `POST /admin/deletion-requests/${id}/status`,
      ],
      [
        `POST /admin/articles/${id}/discard-correction`,
        `POST /admin/articles/${id}/discard-correction`,
      ],
    ] as const) {
      const send = (route: string) => {
        const [method, path] = route.split(" ") as [string, string];
        return call(method, path);
      };
      expect((await send(first)).status).not.toBe(429);
      expect((await send(second)).status).toBe(429);
    }
  });

  const id = randomUUID();
  it.each([
    ["account", "signedIn", `POST /me/consents/${id}/withdraw`],
    ["dealer", "dealerJoin", "POST /dealer/applications"],
    ["listing", "signedIn", `PATCH /listings/${id}`],
    ["enquiry", "signedIn", `POST /seller/enquiries/${id}/status`],
    ["listing moderation", "staff", "GET /admin/listings"],
    ["product admin", "staff", "GET /admin/products"],
    ["verification admin", "staff", "GET /admin/verifications"],
    ["catalogue editor", "staff", "GET /admin/catalogue/drafts"],
    ["article editor", "staff", "GET /admin/articles"],
    ["identity", "signedIn", `GET /auth/access/account/${id}`],
    ["audit", "staff", "GET /admin/audit-events"],
    ["media", "signedIn", `GET /media/${id}/read-url`],
  ] as const)("limits the %s routes per person", async (_, policy, route) => {
    const call = await start(redisUrl, {
      [policy]: [{ by: "user", limit: 1, seconds: 60 }],
    });
    const [method, path] = route.split(" ") as [string, string];
    expect((await call(method, path)).status).not.toBe(429);
    const res = await call(method, path);
    expect(res.status).toBe(429);
    expect(Number(res.headers.get("retry-after"))).toBeGreaterThan(0);
    expect((await call(method, path, "b")).status).not.toBe(429);
  });

  it("limits the public charging reads per address", async () => {
    const call = await start(
      redisUrl,
      { chargingPublic: [{ by: "ip", limit: 1, seconds: 60 }] },
      { API_TRUSTED_PROXY_HOPS: "1", CHARGING_ENABLED: "true" },
    );
    const from = (address: string) => ({ "X-Forwarded-For": address });
    const read = (path: string, address: string) =>
      call("GET", path, "a", from(address));
    expect((await read("/charging/stations", "203.0.113.1")).status).toBe(200);
    // Both reads draw on one budget.
    const res = await read("/charging/stations/demo-harbour", "203.0.113.1");
    expect(res.status).toBe(429);
    expect(Number(res.headers.get("retry-after"))).toBeGreaterThan(0);
    expect((await read("/charging/stations", "203.0.113.2")).status).toBe(200);
  });

  it("limits an address across accounts, and opens again after the window", async () => {
    const call = await start(
      redisUrl,
      { cartSet: [{ by: "ip", limit: 1, seconds: 1 }] },
      { API_TRUSTED_PROXY_HOPS: "1" },
    );
    expect((await call("PUT", cartItem, "a")).status).toBe(404);
    expect((await call("PUT", cartItem, "b")).status).toBe(429);
    await expect
      .poll(async () => (await call("PUT", cartItem, "b")).status, {
        timeout: 5000,
        interval: 500,
      })
      .toBe(404);
  });

  it("believes a forwarded address only from a configured proxy", async () => {
    const limits = {
      cartSet: [{ by: "ip" as const, limit: 1, seconds: 60 }],
    };
    const from = (address: string) => ({ "X-Forwarded-For": address });
    // Without a configured proxy, req.ip is the web gateway: no IP rule applies.
    const direct = await start(redisUrl, limits);
    await direct("PUT", cartItem, "a", from("203.0.113.1"));
    expect(
      (await direct("PUT", cartItem, "b", from("203.0.113.1"))).status,
    ).toBe(404);
    const proxied = await start(redisUrl, limits, {
      API_TRUSTED_PROXY_HOPS: "1",
    });
    await proxied("PUT", cartItem, "a", from("203.0.113.1"));
    expect(
      (await proxied("PUT", cartItem, "a", from("203.0.113.2"))).status,
    ).toBe(404);
    expect(
      (await proxied("PUT", cartItem, "a", from("203.0.113.1"))).status,
    ).toBe(429);
  });

  it("lets writes through, promptly, when Redis is down", async () => {
    const call = await start("redis://127.0.0.1:1", {
      cartSet: [{ by: "user", limit: 0, seconds: 60 }],
    });
    const before = Date.now();
    expect((await call("PUT", cartItem)).status).toBe(404);
    expect(Date.now() - before).toBeLessThan(1500);
  });
});
