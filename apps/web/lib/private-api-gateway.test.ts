import { EVONE_SESSION_COOKIE, LOCAL_EMAIL_ORIGIN } from "@evone/contracts";
import { NextRequest } from "next/server";
import { afterEach, expect, it, vi } from "vitest";

vi.mock("./auth/local-email", () => ({
  authOrigin: () => "http://127.0.0.1:3000",
  authApiOrigin: () => "http://127.0.0.1:4000",
}));
const { forwardPrivateJson, readLimited } =
  await import("./private-api-gateway");

afterEach(() => vi.unstubAllGlobals());

it("answers with a retryable message when the API is down", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(() => Promise.reject(new TypeError("fetch failed"))),
  );
  const res = await forwardPrivateJson(
    new NextRequest(`${LOCAL_EMAIL_ORIGIN}/cart/api`, {
      headers: {
        host: new URL(LOCAL_EMAIL_ORIGIN).host,
        cookie: `${EVONE_SESSION_COOKIE}=synthetic`,
      },
    }),
    "cart",
  );
  expect(res.status).toBe(503);
  expect((await res.json()).error.message).toContain("Retry");
});

it("passes the client address up and Retry-After back", async () => {
  const upstream = vi.fn(() =>
    Promise.resolve(
      new Response("{}", { status: 429, headers: { "Retry-After": "30" } }),
    ),
  );
  vi.stubGlobal("fetch", upstream);
  const host = new URL(LOCAL_EMAIL_ORIGIN).host;
  const res = await forwardPrivateJson(
    new NextRequest(`${LOCAL_EMAIL_ORIGIN}/cart/api`, {
      headers: {
        host,
        cookie: `${EVONE_SESSION_COOKIE}=synthetic`,
        "x-forwarded-for": "203.0.113.1",
      },
    }),
    "cart",
  );
  expect(res.status).toBe(429);
  expect(res.headers.get("retry-after")).toBe("30");
  expect(upstream).toHaveBeenCalledWith(
    expect.any(String),
    expect.objectContaining({
      headers: expect.objectContaining({ "X-Forwarded-For": "203.0.113.1" }),
    }),
  );
});

it("stops reading a body that passes the limit", async () => {
  const post = (body: string) =>
    new Request("http://127.0.0.1:3000", { method: "POST", body });
  expect(await readLimited(post("abcd"), 4)).toBe("abcd");
  expect(await readLimited(post("abcde"), 4)).toBeNull();
});
