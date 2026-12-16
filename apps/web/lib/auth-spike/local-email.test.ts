import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { GET, POST } from "../../app/auth-spike/email/[operation]/route";

const origin = "http://127.0.0.1:3000";
const sessionCookie = "__Secure-evone-email-spike.session_token=synthetic";
const context = (operation: string) => ({
  params: Promise.resolve({ operation }),
});
const request = (operation: string, requestOrigin = origin) =>
  new Request(`${origin}/auth-spike/email/${operation}`, {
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
    new Request(`${origin}/auth-spike/email/session`, {
      headers: { host: "127.0.0.1:3000" },
    }),
    context("session"),
  );
  expect(response.status).toBe(503);
  expect(fetch).not.toHaveBeenCalled();
});
