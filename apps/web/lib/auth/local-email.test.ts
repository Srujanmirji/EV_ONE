import { deletionAdminEnabled } from "../deletion-admin/config";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { authEnabled } from "./local-email";
import { accountEnabled } from "../account/config";
import { articleEditorEnabled } from "../article-editor/config";
import { auditAdminEnabled } from "../audit-admin/config";
import { dealersEnabled } from "../dealer/config";
import { verificationAdminEnabled } from "../verification-admin/config";
import { GET, POST } from "../../app/auth/email/[operation]/route";

const origin = "http://127.0.0.1:3000";
const sessionCookie = "__Secure-evone.session_token=synthetic";
const context = (operation: string) => ({
  params: Promise.resolve({ operation }),
});
const request = (operation: string, requestOrigin = origin) =>
  new Request(`${origin}/auth/email/${operation}`, {
    method: "POST",
    headers: { host: "127.0.0.1:3000", origin: requestOrigin },
    body: "{}",
  });

beforeEach(() => {
  vi.stubEnv("NODE_ENV", "development");
  vi.stubEnv("LOCAL_EMAIL_AUTH_ENABLED", "true");
  vi.stubEnv("API_BASE_URL", "http://127.0.0.1:4000");
  vi.stubGlobal("fetch", vi.fn());
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it("returns 404 when disabled and blocks foreign origins or unlisted operations", async () => {
  vi.stubEnv("NODE_ENV", "production");
  expect((await POST(request("send"), context("send"))).status).toBe(404);
  vi.stubEnv("NODE_ENV", "development");
  expect(
    (await POST(request("send", "https://example.test"), context("send")))
      .status,
  ).toBe(403);
  expect(
    (await POST(request("verify-token"), context("verify-token"))).status,
  ).toBe(404);
  expect(fetch).not.toHaveBeenCalled();
});

it("rebuilds a successful browser response with only EVONE session cookies", async () => {
  const upstream = Response.json(
    { ok: true, token: "synthetic-hidden-value" },
    { headers: { "Set-Cookie": `${sessionCookie}; HttpOnly; Secure` } },
  );
  upstream.headers.append("Set-Cookie", "unrelated=synthetic");
  vi.mocked(fetch).mockResolvedValue(upstream);
  const response = await POST(request("verify"), context("verify"));
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(response.headers.getSetCookie()).toEqual([
    `${sessionCookie}; HttpOnly; Secure`,
  ]);
  expect(await response.json()).toEqual({ ok: true });
  expect(vi.mocked(fetch).mock.calls[0]?.[0]).toBe(
    "http://127.0.0.1:4000/api/v1/dev/email-auth/verify",
  );
});

it("allows only the fixed loopback upstream", async () => {
  vi.stubEnv("API_BASE_URL", "https://example.test");
  const response = await GET(
    new Request(`${origin}/auth/email/session`, {
      headers: { host: "127.0.0.1:3000" },
    }),
    context("session"),
  );
  expect(response.status).toBe(503);
  expect(fetch).not.toHaveBeenCalled();
});

it("is off in production unless enabled with an HTTPS origin", () => {
  const env = {
    NODE_ENV: "production",
    AUTH_ENABLED: "true",
    AUTH_PUBLIC_ORIGIN: "https://evone.example",
  };
  expect(authEnabled(env)).toBe(true);
  for (const change of [
    { AUTH_ENABLED: undefined },
    { AUTH_PUBLIC_ORIGIN: undefined },
    { AUTH_PUBLIC_ORIGIN: "http://evone.example" },
    { AUTH_ENABLED: undefined, LOCAL_EMAIL_AUTH_ENABLED: "true" },
  ])
    expect(authEnabled({ ...env, ...change })).toBe(false);
});

it("relays in production only for the configured host and a known client IP", async () => {
  const proxyKey = "p".repeat(43);
  for (const [name, value] of Object.entries({
    NODE_ENV: "production",
    AUTH_ENABLED: "true",
    AUTH_PUBLIC_ORIGIN: "https://evone.example",
    AUTH_CLIENT_IP_HEADER: "x-real-ip",
    API_BASE_URL: "https://api.evone.example",
  }))
    vi.stubEnv(name, value);
  vi.stubEnv("AUTH_PROXY_SECRET", proxyKey);
  const upstream = vi
    .fn<typeof fetch>()
    .mockResolvedValue(
      Response.json({ authenticated: false, delivery: "email" }),
    );
  vi.stubGlobal("fetch", upstream);
  const call = (headers: Record<string, string>) =>
    GET(
      new Request("https://evone.example/auth/email/session", {
        headers,
      }),
      { params: Promise.resolve({ operation: "session" }) },
    );
  const host = { host: "evone.example" };
  expect((await call({ host: "127.0.0.1:3000" })).status).toBe(404);
  expect((await call(host)).status).toBe(503);
  expect(
    (await call({ ...host, "x-real-ip": "198.51.100.9, 203.0.113.7" })).status,
  ).toBe(200);
  expect(upstream).toHaveBeenCalledTimes(1);
  expect(upstream.mock.calls[0]![1]!.headers).toMatchObject({
    "x-evone-proxy-secret": proxyKey,
    "x-evone-client-ip": "203.0.113.7",
  });
});

it("turns every signed-in workspace on under production sign-in", () => {
  const env = {
    NODE_ENV: "production",
    AUTH_ENABLED: "true",
    AUTH_PUBLIC_ORIGIN: "https://evone.example",
    ACCOUNT_ENABLED: "true",
    ARTICLE_EDITOR_ENABLED: "true",
    AUDIT_ADMIN_ENABLED: "true",
    DEALERS_ENABLED: "true",
    DELETION_ADMIN_ENABLED: "true",
    VERIFICATION_ADMIN_ENABLED: "true",
  };
  for (const enabled of [
    accountEnabled,
    articleEditorEnabled,
    auditAdminEnabled,
    dealersEnabled,
    deletionAdminEnabled,
    verificationAdminEnabled,
  ]) {
    expect(enabled(env)).toBe(true);
    expect(enabled({ ...env, AUTH_ENABLED: "false" })).toBe(false);
  }
});
