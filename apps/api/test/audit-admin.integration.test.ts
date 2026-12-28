import { randomUUID } from "node:crypto";
import type { INestApplication } from "@nestjs/common";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AuditEventListResponse } from "@evone/contracts";
import type { DbClient } from "@evone/db";
import { loadConfig } from "../src/config/env.js";
import { API_PREFIX, createApp } from "../src/create-app.js";
import {
  seedSessions,
  sessionEnv,
  sessionHeaders,
  sessionIssuer,
} from "./session-fixture.js";
import { databaseUrl, db, run } from "./support.js";

// Audit rows are append-only and hold their actor, so nothing here is removed:
// every assertion is scoped to ids made by this run.
const apps: INestApplication[] = [];
const subject = (name: string) => `audit_${run}_${name}`;
const users = {
  admin: { role: "ADMIN" },
  pager: { role: "ADMIN" },
  editor: { role: "EDITOR" },
  moderator: { role: "MODERATOR" },
  user: { role: "USER" },
  stranger: {},
  expired: { role: "ADMIN", expiresAt: new Date("2000-01-01T00:00:00Z") },
  suspended: { role: "ADMIN", status: "SUSPENDED" },
} as const;
type Who = keyof typeof users;
const ids = {} as Record<Who, string>;

async function start(client: DbClient) {
  const app = await createApp({
    db: client,
    config: loadConfig({
      ...sessionEnv,
      AUDIT_ADMIN_ENABLED: "true",
      DATABASE_URL: databaseUrl,
      REDIS_URL: "redis://127.0.0.1:6379",
    }),
  });
  apps.push(app);
  await app.listen(0, "127.0.0.1");
  const base = `${await app.getUrl()}/${API_PREFIX}/admin/audit-events`;
  return (query = "", who?: Who, requestId: string = randomUUID()) =>
    fetch(`${base}${query}`, {
      headers: {
        ...(who ? sessionHeaders(subject(who)) : {}),
        "X-Request-ID": requestId,
      },
    });
}

let call: Awaited<ReturnType<typeof start>>;

const seed = (
  data: Partial<Parameters<typeof db.auditEvent.create>[0]["data"]>,
) =>
  db.auditEvent.create({
    data: {
      actorUserId: ids.user,
      scope: "ACCOUNT",
      scopeId: randomUUID(),
      action: "ORDER_READ",
      outcome: "ALLOWED",
      requestId: randomUUID(),
      ...data,
    } as Parameters<typeof db.auditEvent.create>[0]["data"],
  });

async function page(query: string, who: Who = "admin") {
  const res = await call(query, who);
  expect(res.status).toBe(200);
  return AuditEventListResponse.parse(await res.json()).data;
}

beforeAll(async () => {
  await seedSessions(db, ...Object.keys(users).map(subject));
  for (const [name, spec] of Object.entries(users)) {
    const row = await db.user.create({
      data: {
        authIssuer: sessionIssuer,
        authProviderId: subject(name),
        status: "status" in spec ? spec.status : "ACTIVE",
        ...("role" in spec
          ? {
              roles: {
                create: {
                  role: spec.role,
                  scopeType: "GLOBAL",
                  ...("expiresAt" in spec ? { expiresAt: spec.expiresAt } : {}),
                },
              },
            }
          : {}),
      },
    });
    ids[name as Who] = row.id;
  }
  call = await start(db);
});

afterAll(async () => {
  for (const app of apps) await app.close();
  await db.$disconnect();
});

describe("GET /admin/audit-events", () => {
  it("gives an admin ids and codes only, and records the read", async () => {
    const resourceId = randomUUID();
    const seeded = await seed({ resourceId, outcome: "DENIED" });
    const requestId = randomUUID();

    const res = await call(`?resourceId=${resourceId}`, "admin", requestId);

    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const text = await res.text();
    // The strict schema refuses any extra field, such as an email or a scope.
    expect(AuditEventListResponse.parse(JSON.parse(text)).data).toEqual({
      items: [
        {
          id: seeded.id,
          createdAt: seeded.createdAt.toISOString(),
          action: "ORDER_READ",
          outcome: "DENIED",
          actorId: ids.user,
          resourceId,
          requestId: seeded.requestId,
        },
      ],
      nextCursor: null,
    });
    expect(text).not.toContain("@");
    expect(text).not.toContain(subject("user"));
    expect(
      await db.auditEvent.findMany({ where: { requestId } }),
    ).toMatchObject([
      { action: "AUDIT_READ", outcome: "ALLOWED", actorUserId: ids.admin },
    ]);
  });

  it.each([
    "editor",
    "moderator",
    "user",
    "stranger",
    "expired",
    "suspended",
  ] as const)("refuses %s and records the refusal", async (who) => {
    const requestId = randomUUID();

    const res = await call("", who, requestId);

    expect(res.status).toBe(403);
    expect(await res.json()).not.toHaveProperty("data");
    expect(
      await db.auditEvent.findMany({ where: { requestId } }),
    ).toMatchObject([
      { action: "AUDIT_READ", outcome: "DENIED", actorUserId: ids[who] },
    ]);
  });

  it("refuses a request without a session", async () => {
    expect((await call()).status).toBe(401);
  });

  it("pages newest first with no gap or repeat while reads add rows", async () => {
    // Only the pager's rows: each read below adds one more to this same set.
    const tied = new Date("2001-05-05T05:05:05.000Z");
    const seeded = [];
    for (const createdAt of [
      new Date("2001-05-04T00:00:00.000Z"),
      tied,
      tied,
      tied,
      tied,
      new Date("2001-05-06T00:00:00.000Z"),
    ])
      seeded.push(await seed({ actorUserId: ids.pager, createdAt }));
    const expected = seeded
      .sort(
        (a, b) =>
          b.createdAt.getTime() - a.createdAt.getTime() ||
          (a.id < b.id ? 1 : -1),
      )
      .map(({ id }) => id);

    const seen: string[] = [];
    let cursor: string | null = null;
    do {
      const data: Awaited<ReturnType<typeof page>> = await page(
        `?actorId=${ids.pager}&limit=2${cursor ? `&cursor=${cursor}` : ""}`,
        "pager",
      );
      seen.push(...data.items.map(({ id }) => id));
      cursor = data.nextCursor;
    } while (cursor && seen.length <= expected.length);

    expect(seen).toEqual(expected);
    const after = await page(`?actorId=${ids.pager}&limit=50`);
    expect(after.items.map(({ action }) => action)).toEqual([
      "AUDIT_READ",
      "AUDIT_READ",
      "AUDIT_READ",
      ...expected.map(() => "ORDER_READ"),
    ]);
  });

  it("returns 20 rows unless asked otherwise", async () => {
    const resourceId = randomUUID();
    for (let i = 0; i < 21; i++) await seed({ resourceId });

    const first = await page(`?resourceId=${resourceId}`);

    expect(first.items).toHaveLength(20);
    expect(first.nextCursor).toBe(first.items[19]!.id);
  });

  it("filters by action, outcome and a time range that excludes its end", async () => {
    const resourceId = randomUUID();
    const at = (day: number) => new Date(Date.UTC(2002, 0, day));
    const one = await seed({ resourceId, createdAt: at(1) });
    const two = await seed({
      resourceId,
      createdAt: at(2),
      action: "REFUND_APPROVE",
    });
    const three = await seed({
      resourceId,
      createdAt: at(3),
      outcome: "DENIED",
    });
    const found = async (query: string) =>
      (await page(`?resourceId=${resourceId}&${query}`)).items.map(
        ({ id }) => id,
      );

    expect(await found("action=REFUND_APPROVE")).toEqual([two.id]);
    expect(await found("outcome=DENIED")).toEqual([three.id]);
    expect(
      await found(
        `from=${at(1).toISOString()}&to=${at(3).toISOString()}&limit=50`,
      ),
    ).toEqual([two.id, one.id]);
  });

  it.each([
    "2001-01-01T00:00:00Z",
    "2001-01-01T00:00:00.123456789Z",
    "0000-01-01T00:00:00Z",
    "9999-12-31T23:59:59.999Z",
  ])("takes every time the contract accepts: %s", async (time) => {
    await page(`?from=${time}`);
    await page(`?to=${time}`);
  });

  it.each([
    "action=NOPE",
    "action=",
    "outcome=MAYBE",
    "actorId=abc",
    "resourceId=abc",
    "cursor=abc",
    "from=2026-01-01",
    "to=yesterday",
    "limit=0",
    "limit=51",
    "email=someone",
  ])("answers 400 to ?%s", async (query) => {
    const res = await call(`?${query}`, "admin");

    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({
      error: { code: "VALIDATION_ERROR" },
    });
  });

  it("gives nothing when the read cannot be recorded", async () => {
    const broken = db.$extends({
      query: {
        auditEvent: {
          create() {
            return Promise.reject(new Error("synthetic audit outage"));
          },
        },
      },
    }) as unknown as DbClient;
    const failing = await start(broken);

    const res = await failing("", "admin");

    expect(res.status).toBe(503);
    expect(await res.json()).not.toHaveProperty("data");
  });
});
