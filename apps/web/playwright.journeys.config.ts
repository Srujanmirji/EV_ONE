import { mkdirSync } from "node:fs";
import { defineConfig, devices } from "@playwright/test";
import { API_PORT, INBOX, MEDIA_PORT, WEB_ORIGIN } from "./journeys/env";

/**
 * Buyer, seller, dealer and staff journeys (EV-073). Local email sign-in only
 * exists in development, so this runs `next dev`; the production refusals are
 * covered by playwright.config.ts. Every record is fictional.
 */
const databaseUrl = process.env.DATABASE_URL ?? "";
if (!databaseUrl)
  throw new Error("Journeys need DATABASE_URL (migrated and seeded).");
const redisUrl = process.env.REDIS_URL ?? "redis://127.0.0.1:6379";
const executablePath = process.env.PW_CHROMIUM_EXECUTABLE;

mkdirSync(INBOX, { recursive: true, mode: 0o700 });

const feature = [
  "ACCOUNT_ENABLED",
  "ARTICLE_EDITOR_ENABLED",
  "AUDIT_ADMIN_ENABLED",
  "CART_ENABLED",
  "CATALOGUE_EDITOR_ENABLED",
  "DEALERS_ENABLED",
  "DELETION_ADMIN_ENABLED",
  "ENQUIRIES_ENABLED",
  "LISTING_REVIEW_ENABLED",
  "LOCAL_SELL_ENABLED",
  "PRODUCT_ADMIN_ENABLED",
  "VERIFICATION_ADMIN_ENABLED",
];

export default defineConfig({
  testDir: "./journeys",
  // The journeys are one story: sign-in, sell, moderate, buy.
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  reporter: "list",
  // `next dev` compiles each route on first visit.
  timeout: 180_000,
  expect: { timeout: 30_000 },
  outputDir: "./test-results/journeys",
  use: {
    ...devices["Desktop Chrome"],
    viewport: { width: 1280, height: 900 },
    baseURL: WEB_ORIGIN,
    trace: "retain-on-failure",
    channel: "chromium",
    launchOptions: executablePath ? { executablePath } : {},
  },
  projects: [
    { name: "sign-in", testMatch: /sign-in\.setup\.ts/ },
    {
      name: "journeys",
      testMatch: /\.journey\.ts/,
      dependencies: ["sign-in"],
    },
  ],
  webServer: [
    {
      command: "node journeys/media-server.mjs",
      port: MEDIA_PORT,
      reuseExistingServer: false,
      env: {
        JOURNEY_MEDIA_PORT: String(MEDIA_PORT),
        JOURNEY_WEB_ORIGIN: WEB_ORIGIN,
      },
    },
    {
      command: "node ../api/dist/main.js",
      url: `http://127.0.0.1:${API_PORT}/api/v1/health/ready`,
      reuseExistingServer: false,
      timeout: 60_000,
      env: {
        NODE_ENV: "development",
        API_HOST: "127.0.0.1",
        API_PORT: String(API_PORT),
        DATABASE_URL: databaseUrl,
        REDIS_URL: redisUrl,
        LOCAL_EMAIL_AUTH_ENABLED: "true",
        // Not a secret: it only signs sessions in this disposable stack.
        LOCAL_EMAIL_AUTH_SECRET: "journeys-only-".padEnd(43, "x"),
        LOCAL_EMAIL_AUTH_INBOX: INBOX,
        MEDIA_MODE: "r2-local",
        MEDIA_ENDPOINT: `http://127.0.0.1:${MEDIA_PORT}`,
        MEDIA_BUCKET: "local-media",
        MEDIA_ACCESS_KEY_ID: "synthetic-key",
        MEDIA_SECRET_ACCESS_KEY: "synthetic-secret",
        LOCAL_LISTING_PREVIEWS: "true",
      },
    },
    {
      command: "pnpm dev --port 3000",
      url: WEB_ORIGIN,
      reuseExistingServer: false,
      timeout: 120_000,
      env: {
        API_BASE_URL: `http://127.0.0.1:${API_PORT}`,
        LOCAL_EMAIL_AUTH_ENABLED: "true",
        ...Object.fromEntries(feature.map((name) => [name, "true"])),
      },
    },
  ],
});
