import "reflect-metadata";
import { readdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { RequestMethod } from "@nestjs/common";
import {
  GUARDS_METADATA,
  METHOD_METADATA,
  PATH_METADATA,
} from "@nestjs/common/constants.js";
import { beforeAll, describe, expect, it } from "vitest";
import { routes } from "@evone/contracts";
import { WorkspaceAuthGuard } from "../identity/workspace-auth.guard.js";
import { RateLimitGuard } from "./rate-limit.js";

// Signed-in reads that write an audit row, so one account can grow that table.
const AUDITED_READS = [
  "get /auth/access/{scope}/{scopeId}",
  "get /media/{id}/read-url",
  "get /me/export",
  "get /seller/listings",
  "get /listings/{id}",
  "get /dealer/me",
  "get /dealer/{dealerId}/inventory",
  "get /dealer/{dealerId}/enquiries",
  "get /dealer/{dealerId}/team",
  "get /admin/dealers",
  "get /admin/listings",
  "get /admin/listings/{id}",
  "get /admin/listing-reports",
  "get /admin/verifications",
  "get /admin/verification-listings/{slug}",
  "get /admin/inspection-partners",
  "get /admin/products",
  "get /admin/products/{id}",
  "get /admin/product-variants",
  "get /admin/catalogue/drafts",
  "get /admin/catalogue/drafts/{id}",
  "get /admin/articles",
  "get /admin/articles/{id}",
  "get /admin/audit-events",
  "get /admin/deletion-requests",
  "get /admin/orders",
  "get /admin/orders/{id}",
  "get /admin/finance-leads",
  "get /admin/charger-reports",
];

interface Handler {
  key: string;
  guards: unknown[];
}

const handlers: Handler[] = [];
const source = fileURLToPath(new URL("..", import.meta.url));

const guardsOf = (target: object) =>
  (Reflect.getMetadata(GUARDS_METADATA, target) ?? []) as unknown[];

// Read from disk, so a new controller is covered without being listed here.
beforeAll(async () => {
  const files = readdirSync(source, { recursive: true, encoding: "utf8" });
  for (const file of files.filter((f) => f.endsWith(".controller.ts"))) {
    const exported = (await import(
      pathToFileURL(`${source}/${file}`).href
    )) as Record<string, unknown>;
    for (const controller of Object.values(exported)) {
      if (typeof controller !== "function") continue;
      const prefix = Reflect.getMetadata(PATH_METADATA, controller) as
        string | undefined;
      if (prefix === undefined) continue;
      const prototype = controller.prototype as Record<string, object>;
      for (const name of Object.getOwnPropertyNames(prototype)) {
        const handler = prototype[name]!;
        const method = Reflect.getMetadata(METHOD_METADATA, handler) as
          RequestMethod | undefined;
        if (method === undefined) continue;
        const path = [
          prefix,
          Reflect.getMetadata(PATH_METADATA, handler) as string,
        ]
          .join("/")
          .split("/")
          .filter(Boolean)
          .join("/")
          .replace(/:(\w+)/g, "{$1}");
        handlers.push({
          key: `${RequestMethod[method].toLowerCase()} /${path}`,
          // The order Nest runs them in.
          guards: [...guardsOf(controller), ...guardsOf(handler)],
        });
      }
    }
  }
}, 30_000);

const limited = (handler: Handler) => handler.guards.includes(RateLimitGuard);
const signedIn = (handler: Handler) =>
  handler.guards.includes(WorkspaceAuthGuard);

describe("rate-limit coverage", () => {
  it("finds the handlers it is meant to check", () => {
    const keys = handlers.map((h) => h.key);
    expect(keys.sort()).toEqual(
      routes.map((r) => `${r.method} ${r.path}`).sort(),
    );
    expect(AUDITED_READS.filter((key) => !keys.includes(key))).toEqual([]);
  });

  it("limits every signed-in write and audited read", () => {
    expect(
      handlers
        .filter(
          (h) =>
            signedIn(h) &&
            (!h.key.startsWith("get ") || AUDITED_READS.includes(h.key)) &&
            !limited(h),
        )
        .map((h) => h.key),
    ).toEqual([]);
  });

  // Before the session guard the per-user rules are skipped; after a
  // permission guard a refused call has already written its audit row.
  it("counts straight after the session is checked", () => {
    expect(
      handlers
        .filter(
          (h) =>
            signedIn(h) &&
            limited(h) &&
            h.guards.indexOf(RateLimitGuard) !==
              h.guards.indexOf(WorkspaceAuthGuard) + 1,
        )
        .map((h) => h.key),
    ).toEqual([]);
  });

  it("limits the public charging reads, not health or the webhook", () => {
    const has = (key: string) => limited(handlers.find((h) => h.key === key)!);
    expect(has("get /charging/stations")).toBe(true);
    expect(has("get /charging/stations/{id}")).toBe(true);
    expect(has("get /health/live")).toBe(false);
    expect(has("get /health/ready")).toBe(false);
    expect(has("post /payments/webhook")).toBe(false);
  });

  it("documents 429 on exactly the limited operations", () => {
    const documented = routes
      .filter((r) => 429 in r.responses)
      .map((r) => `${r.method} ${r.path}`)
      .sort();
    expect(
      handlers
        .filter(limited)
        .map((h) => h.key)
        .sort(),
    ).toEqual(documented);
  });
});
