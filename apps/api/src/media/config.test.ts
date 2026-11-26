import { it, expect } from "vitest";
import { loadConfig, ConfigError } from "../config/env.js";
import { authEnv } from "../../test/auth-fixture.js";
const env = {
  ...authEnv,
  NODE_ENV: "test",
  DATABASE_URL: "postgres://local:local@127.0.0.1/local",
  REDIS_URL: "redis://127.0.0.1:6379",
  MEDIA_MODE: "r2-local",
  MEDIA_ENDPOINT: "http://127.0.0.1:9000",
  MEDIA_BUCKET: "local-media",
  MEDIA_ACCESS_KEY_ID: "synthetic-key",
  MEDIA_SECRET_ACCESS_KEY: "synthetic-secret",
};
it("media is disabled by default and enabled only on a local authenticated API", () => {
  expect(loadConfig({ ...env, MEDIA_MODE: undefined }).media.mode).toBe(
    "disabled",
  );
  expect(loadConfig(env).media.mode).toBe("r2-local");
  for (const patch of [
    { NODE_ENV: "production" },
    { API_HOST: "0.0.0.0" },
    { AUTH_MODE: "disabled" },
    { MEDIA_ENDPOINT: "https://attacker.example" },
    { MEDIA_ENDPOINT: "not-a-url" },
    { MEDIA_ENDPOINT: "http://127.0.0.1:9000/path" },
    { MEDIA_SECRET_ACCESS_KEY: "" },
  ])
    expect(() => loadConfig({ ...env, ...patch })).toThrow(ConfigError);
});
it("configuration errors never contain secrets", () => {
  expect(() =>
    loadConfig({ ...env, MEDIA_ENDPOINT: "https://secret-value.example" }),
  ).toThrow(/MEDIA_ENDPOINT/);
  try {
    loadConfig({ ...env, MEDIA_ENDPOINT: "https://secret-value.example" });
  } catch (error) {
    expect(String(error)).not.toContain("secret-value");
  }
});

it("public demo previews require explicit opt-in and loopback-only storage", () => {
  expect(loadConfig(env).media).toMatchObject({ listingPreviews: false });
  const enabled = { ...env, LOCAL_LISTING_PREVIEWS: "true" };
  expect(loadConfig(enabled).media).toMatchObject({ listingPreviews: true });
  for (const patch of [
    { MEDIA_MODE: "disabled" },
    { NODE_ENV: "production" },
    { API_HOST: "0.0.0.0" },
    {
      MEDIA_ENDPOINT:
        "https://aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.r2.cloudflarestorage.com",
    },
  ]) {
    expect(() => loadConfig({ ...enabled, ...patch })).toThrow(ConfigError);
  }
});

it("EVONE session media uses loopback fixtures without Clerk and refuses hosted storage", () => {
  const local = {
    ...env,
    NODE_ENV: "development",
    AUTH_MODE: "disabled",
    LOCAL_EMAIL_AUTH_ENABLED: "true",
    LOCAL_EMAIL_AUTH_SECRET: "a".repeat(43),
    LOCAL_EMAIL_AUTH_INBOX: "/tmp/evone-synthetic-inbox",
  };
  expect(loadConfig(local).media.mode).toBe("r2-local");
  const hosted =
    "https://aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.r2.cloudflarestorage.com";
  expect(() => loadConfig({ ...local, MEDIA_ENDPOINT: hosted })).toThrow(
    /MEDIA_ENDPOINT/,
  );
  expect(() =>
    loadConfig({ ...local, ...authEnv, MEDIA_ENDPOINT: hosted }),
  ).toThrow(/MEDIA_ENDPOINT/);
  expect(() => loadConfig({ ...local, NODE_ENV: "production" })).toThrow(
    ConfigError,
  );
  expect(() =>
    loadConfig({ ...local, LOCAL_EMAIL_AUTH_ENABLED: "false" }),
  ).toThrow(/AUTH_MODE/);
});
