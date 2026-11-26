import type { INestApplication } from "@nestjs/common";
import { createEvoneClient } from "@evone/sdk";
import { afterAll, beforeAll, expect, it } from "vitest";
import { sessionEnv } from "../../test/session-fixture.js";
import { loadConfig } from "../config/env.js";
import { createApp } from "../create-app.js";

const env = {
  DATABASE_URL: "postgresql://unused@127.0.0.1:1/unused",
  REDIS_URL: "redis://127.0.0.1:1",
};

let disabled: INestApplication;
let enabled: INestApplication;
beforeAll(async () => {
  disabled = await createApp({
    db: {} as never,
    config: loadConfig({ ...env, NODE_ENV: "production" }),
  });
  enabled = await createApp({
    db: {} as never,
    config: loadConfig({ ...env, ...sessionEnv }),
  });
  await disabled.listen(0, "127.0.0.1");
  await enabled.listen(0, "127.0.0.1");
});
afterAll(async () => {
  await disabled.close();
  await enabled.close();
});

it("keeps the development email route off in production and rejects bearer authentication", async () => {
  const origin = await disabled.getUrl();
  expect((await fetch(`${origin}/api/v1/dev/email-auth/session`)).status).toBe(
    404,
  );
  const api = createEvoneClient({ origin });
  for (const headers of [
    { Authorization: "Bearer synthetic.legacy.token" },
    { Cookie: "synthetic-invalid-cookie" },
  ]) {
    const response = await api.GET("/auth/session", { headers });
    expect(response.response.status).toBe(401);
    expect(response.response.headers.get("Cache-Control")).toBe("no-store");
  }
});

it("denies a malformed session before accessing the database", async () => {
  const origin = await enabled.getUrl();
  const response = await fetch(`${origin}/api/v1/auth/session`, {
    headers: {
      Cookie: "__Secure-evone-email-spike.session_token=synthetic.invalid",
    },
  });
  expect(response.status).toBe(401);
  expect(response.headers.get("Cache-Control")).toBe("no-store");
});
