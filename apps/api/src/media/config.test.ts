import { it, expect } from "vitest";
import { loadConfig, ConfigError } from "../config/env.js";
import { sessionEnv } from "../../test/session-fixture.js";

const env = {
  ...sessionEnv,
  DATABASE_URL: "postgres://local@127.0.0.1/local",
  REDIS_URL: "redis://127.0.0.1:6379",
  MEDIA_MODE: "r2-local",
  MEDIA_ENDPOINT: "http://127.0.0.1:9000",
  MEDIA_BUCKET: "local-media",
  MEDIA_ACCESS_KEY_ID: "synthetic-key",
  MEDIA_SECRET_ACCESS_KEY: "synthetic-secret",
};
it("requires opt-in EVONE sessions and loopback storage", () => {
  expect(loadConfig({ ...env, MEDIA_MODE: undefined }).media.mode).toBe(
    "disabled",
  );
  expect(loadConfig(env).media.mode).toBe("r2-local");
  for (const patch of [
    { NODE_ENV: "production" },
    { NODE_ENV: "test" },
    { API_HOST: "0.0.0.0" },
    { LOCAL_EMAIL_AUTH_ENABLED: "false" },
    {
      MEDIA_ENDPOINT:
        "https://aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.r2.cloudflarestorage.com",
    },
    { MEDIA_ENDPOINT: "http://example.test:9000" },
    { MEDIA_ENDPOINT: "not-a-url" },
    { MEDIA_ENDPOINT: "http://127.0.0.1:9000/path" },
    { MEDIA_SECRET_ACCESS_KEY: "" },
  ]) {
    expect(() => loadConfig({ ...env, ...patch })).toThrow(ConfigError);
  }
});

it("configuration errors never contain secrets", () => {
  const invalid = "https://secret-value.example";
  expect(() => loadConfig({ ...env, MEDIA_ENDPOINT: invalid })).toThrow(
    /MEDIA_ENDPOINT/,
  );
  try {
    loadConfig({ ...env, MEDIA_ENDPOINT: invalid });
  } catch (error) {
    expect(String(error)).not.toContain(invalid);
  }
});

it("public demo previews require a separate explicit opt-in", () => {
  expect(loadConfig(env).media).toMatchObject({ listingPreviews: false });
  const enabled = { ...env, LOCAL_LISTING_PREVIEWS: "true" };
  expect(loadConfig(enabled).media).toMatchObject({ listingPreviews: true });
  expect(() => loadConfig({ ...enabled, MEDIA_MODE: "disabled" })).toThrow(
    ConfigError,
  );
});

it("accepts a real bucket only over an HTTPS origin, in any environment", () => {
  const r2 = {
    ...env,
    NODE_ENV: "production",
    API_HOST: "0.0.0.0",
    LOCAL_EMAIL_AUTH_ENABLED: "false",
    MEDIA_MODE: "r2",
    MEDIA_ENDPOINT:
      "https://aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.r2.cloudflarestorage.com",
  };
  expect(loadConfig(r2).media).toMatchObject({
    mode: "r2",
    listingPreviews: true,
  });
  for (const patch of [
    { MEDIA_ENDPOINT: "http://127.0.0.1:9000" },
    { MEDIA_ENDPOINT: "http://example.test" },
    { MEDIA_ENDPOINT: "https://example.test/bucket" },
    { MEDIA_ENDPOINT: "https://user:pass@example.test" },
    { MEDIA_ENDPOINT: undefined },
    { MEDIA_BUCKET: undefined },
    { MEDIA_SECRET_ACCESS_KEY: "" },
  ])
    expect(() => loadConfig({ ...r2, ...patch })).toThrow(ConfigError);
});

it("runs a real bucket and email notices beside production sign-in", () => {
  const secret = "s".repeat(43);
  const production = {
    ...env,
    NODE_ENV: "production",
    API_HOST: "0.0.0.0",
    LOCAL_EMAIL_AUTH_ENABLED: "false",
    AUTH_ENABLED: "true",
    AUTH_PUBLIC_ORIGIN: "https://evone.example",
    AUTH_SECRET: secret,
    AUTH_PROXY_SECRET: "p".repeat(43),
    AUTH_SMTP_HOST: "smtp.example.test",
    AUTH_SMTP_PORT: "587",
    AUTH_SMTP_TLS: "starttls",
    AUTH_SMTP_FROM: "no-reply@example.test",
    AUTH_SMTP_USER: "synthetic",
    AUTH_SMTP_PASSWORD: "synthetic",
    MEDIA_MODE: "r2",
    MEDIA_ENDPOINT: "https://storage.example.test",
  };
  expect(loadConfig(production)).toMatchObject({
    localEmail: { mode: "production" },
    media: { mode: "r2" },
  });
});
