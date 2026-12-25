import "reflect-metadata";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { INestApplication } from "@nestjs/common";
import type { DbClient } from "@evone/db";
import { AccountModule } from "../account/account.module.js";
import { CatalogueModule } from "../catalogue/catalogue.module.js";
import { ChargingModule } from "../charging/charging.module.js";
import { FinanceModule } from "../finance/finance.module.js";
import { CheckoutModule } from "../checkout/checkout.module.js";
import { loadConfig } from "../config/env.js";
import { API_PREFIX, createApp } from "../create-app.js";
import { EditorialModule } from "../editorial/editorial.module.js";
import { MarketplaceModule } from "../marketplace/marketplace.module.js";
import { FEATURE_FLAGS, OPT_IN, type FeatureFlag } from "./features.js";

const ID = "00000000-0000-4000-8000-000000000000";
const routes: [FeatureFlag, string, string][] = [
  ["ACCOUNT_ENABLED", "GET", "me/export"],
  ["ARTICLE_EDITOR_ENABLED", "GET", "admin/articles"],
  ["CART_ENABLED", "GET", "cart"],
  ["CATALOGUE_EDITOR_ENABLED", "GET", "admin/catalogue/drafts"],
  ["CHARGING_ENABLED", "GET", "admin/charger-reports"],
  ["DEALERS_ENABLED", "GET", "dealer/me"],
  ["DEALERS_ENABLED", "GET", "admin/dealers"],
  ["DELETION_ADMIN_ENABLED", "GET", "admin/deletion-requests"],
  ["ENQUIRIES_ENABLED", "POST", `listings/${ID}/enquiries`],
  ["ENQUIRIES_ENABLED", "GET", "me/favourites"],
  ["LISTING_REVIEW_ENABLED", "GET", "admin/listings"],
  ["LOCAL_SELL_ENABLED", "GET", "seller/listings"],
  ["PRODUCT_ADMIN_ENABLED", "GET", "admin/products"],
  ["VERIFICATION_ADMIN_ENABLED", "GET", "admin/verifications"],
];

// CHECKOUT_ENABLED needs a payment provider; it has its own cases below.
const all = (value: string) =>
  Object.fromEntries(
    FEATURE_FLAGS.filter((name) => name !== "CHECKOUT_ENABLED").map((name) => [
      name,
      value,
    ]),
  );

describe.each([
  ["production, unset", "production", {}, 404],
  ["production, on", "production", all("true"), 401],
  ["development, unset", "development", {}, 401],
  ["development, off", "development", all("false"), 404],
  ["production, not exactly true", "production", all("TRUE"), 404],
])("workspace API flags (%s)", (_name, nodeEnv, flags, status) => {
  let app: INestApplication;
  let base: string;

  beforeAll(async () => {
    app = await createApp({
      // No signed-in request is made, so the database is never reached.
      db: {} as DbClient,
      config: loadConfig({
        NODE_ENV: nodeEnv,
        DATABASE_URL: "postgresql://u:p@127.0.0.1:5432/unused",
        REDIS_URL: "redis://127.0.0.1:6379",
        ...flags,
      }),
    });
    await app.listen(0, "127.0.0.1");
    base = `${await app.getUrl()}/${API_PREFIX}`;
  });
  afterAll(() => app.close());

  it.each(routes)("%s: %s %s", async (flag, method, path) => {
    const res = await fetch(`${base}/${path}`, { method });
    // Deferred features are opt-in: unset is off outside production too.
    const optIn = OPT_IN.has(flag) && !(flag in flags);
    expect(res.status).toBe(optIn ? 404 : status);
  });
});

describe.each([
  ["development, unset", "development", {}, 404],
  ["test, unset", "test", {}, 404],
  ["production, unset", "production", {}, 404],
  ["development, not exactly true", "development", { on: "1" }, 404],
  ["development, on", "development", { on: "true" }, 401],
])(
  "finance is opt-in (%s)",
  (_name, nodeEnv, { on }: { on?: string }, status) => {
    it("answers accordingly", async () => {
      const app = await createApp({
        db: {} as DbClient,
        config: loadConfig({
          NODE_ENV: nodeEnv,
          DATABASE_URL: "postgresql://u:p@127.0.0.1:5432/unused",
          REDIS_URL: "redis://127.0.0.1:6379",
          ...(on ? { FINANCE_LEADS_ENABLED: on } : {}),
        }),
      });
      await app.listen(0, "127.0.0.1");
      const base = `${await app.getUrl()}/${API_PREFIX}`;
      expect((await fetch(`${base}/admin/finance-leads`)).status).toBe(status);
      expect(
        (await fetch(`${base}/finance/leads/loan`, { method: "POST" })).status,
      ).toBe(status);
      const emi = await fetch(`${base}/calculators/emi`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: '{"principalPaise":10000000,"annualRatePercent":12,"months":12}',
      });
      expect(emi.status).toBe(status === 404 ? 404 : 200);
      if (emi.status === 200)
        expect(await emi.json()).toMatchObject({ data: { emiPaise: 888488 } });
      await app.close();
    });
  },
);

describe.each([
  ["unset", {}, 404, 404],
  ["not exactly true", { CHECKOUT_ENABLED: "TRUE" }, 404, 404],
  [
    "on",
    {
      CHECKOUT_ENABLED: "true",
      PAYMENT_PROVIDER: "fake",
      PAYMENT_WEBHOOK_SECRET: "w".repeat(32),
    },
    401,
    400,
  ],
])("checkout routes (%s)", (_name, env, session, unsigned) => {
  let app: INestApplication;
  let base: string;

  beforeAll(async () => {
    app = await createApp({
      db: {} as DbClient,
      config: loadConfig({
        DATABASE_URL: "postgresql://u:p@127.0.0.1:5432/unused",
        REDIS_URL: "redis://127.0.0.1:6379",
        ...env,
      }),
    });
    await app.listen(0, "127.0.0.1");
    base = `${await app.getUrl()}/${API_PREFIX}`;
  });
  afterAll(() => app.close());

  it.each([
    ["POST", "checkout/quote"],
    ["POST", `checkout/orders/${ID}/pay`],
    ["GET", "orders"],
    ["GET", `orders/${ID}`],
    ["POST", `orders/${ID}/cancel`],
    ["GET", "admin/orders"],
    ["POST", `admin/orders/${ID}/reconcile`],
    ["POST", `admin/orders/${ID}/cancel`],
    ["POST", `admin/orders/${ID}/refunds`],
    ["POST", `admin/refunds/${ID}/decision`],
  ])("%s %s", async (method, path) => {
    expect((await fetch(`${base}/${path}`, { method })).status).toBe(session);
  });

  it("webhook", async () => {
    const res = await fetch(`${base}/payments/webhook`, { method: "POST" });
    expect(res.status).toBe(unsigned);
  });
});

it("has a decision for every controller of the gated modules", () => {
  const open = [
    "CatalogueController",
    "PublicArticleController",
    "PublicListingController",
    "PublicProductController",
  ];
  const ungated = [
    AccountModule,
    CatalogueModule,
    CheckoutModule,
    ChargingModule,
    EditorialModule,
    FinanceModule,
    MarketplaceModule,
  ]
    .flatMap((m) => Reflect.getMetadata("controllers", m) as (() => void)[])
    .filter((c) => !Reflect.getMetadata("evone:feature", c))
    .map((c) => c.name);
  expect(ungated.sort()).toEqual(open);
});
