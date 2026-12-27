import { EVONE_SESSION_COOKIE, LOCAL_EMAIL_ORIGIN } from "@evone/contracts";
import { NextRequest } from "next/server";
import { afterEach, expect, it, vi } from "vitest";

const authApiOrigin = vi.hoisted(() =>
  vi.fn<() => string | null>(() => "http://127.0.0.1:4000"),
);
vi.mock("./auth/local-email", () => ({
  authOrigin: () => "http://127.0.0.1:3000",
  authApiOrigin,
}));
const { forwardPrivateJson, readLimited } =
  await import("./private-api-gateway");

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const signedIn = {
  host: new URL(LOCAL_EMAIL_ORIGIN).host,
  cookie: `${EVONE_SESSION_COOKIE}=synthetic`,
};
const getCart = () =>
  new NextRequest(`${LOCAL_EMAIL_ORIGIN}/cart/api`, { headers: signedIn });
const errorLog = () =>
  vi.spyOn(console, "error").mockImplementation(() => undefined);
const logged = (spy: ReturnType<typeof errorLog>) => {
  expect(spy).toHaveBeenCalledTimes(1);
  expect(spy.mock.calls[0]).toHaveLength(1);
  return String(spy.mock.calls[0]![0]);
};
const sentRequestId = (upstream: ReturnType<typeof vi.fn<typeof fetch>>) =>
  new Headers(upstream.mock.calls[0]![1]!.headers).get("x-request-id");

it("answers with a retryable message when the API is down", async () => {
  errorLog();
  vi.stubGlobal(
    "fetch",
    vi.fn(() => Promise.reject(new TypeError("fetch failed"))),
  );
  const res = await forwardPrivateJson(getCart(), "cart");
  expect(res.status).toBe(503);
  expect((await res.json()).error.message).toContain("Retry");
});

it("logs one request ID, shared with the 503 body and the API, and no request data", async () => {
  const spy = errorLog();
  const upstream = vi.fn<typeof fetch>(() =>
    Promise.reject(new TypeError("connect http://upstream-url-marker")),
  );
  vi.stubGlobal("fetch", upstream);
  const res = await forwardPrivateJson(
    new NextRequest(`${LOCAL_EMAIL_ORIGIN}/enquiries/api?q=query-marker`, {
      method: "POST",
      headers: {
        ...signedIn,
        origin: LOCAL_EMAIL_ORIGIN,
        "content-type": "application/json",
        "x-request-id": "11111111-1111-4111-8111-111111111111",
      },
      body: JSON.stringify({ note: "body-marker" }),
    }),
    "listings/path-id-marker/enquiries",
  );
  const { requestId } = (await res.json()).meta;
  const line = logged(spy);
  expect(res.status).toBe(503);
  expect(JSON.parse(line)).toEqual({
    timestamp: expect.any(String),
    level: "error",
    event: "web.api_request_failed",
    route: "listings",
    requestId,
  });
  expect(sentRequestId(upstream)).toBe(requestId);
  // The browser's own ID is not trusted.
  expect(requestId).not.toBe("11111111-1111-4111-8111-111111111111");
  expect(line).not.toMatch(/synthetic|marker/);
});

it("logs an upstream 5xx under the ID the API was given", async () => {
  const spy = errorLog();
  const upstream = vi.fn<typeof fetch>(() =>
    Promise.resolve(new Response("{}", { status: 503 })),
  );
  vi.stubGlobal("fetch", upstream);
  const res = await forwardPrivateJson(getCart(), "cart");
  expect(res.status).toBe(503);
  expect(JSON.parse(logged(spy))).toMatchObject({
    event: "web.api_error_response",
    route: "cart",
    requestId: sentRequestId(upstream),
  });
});

it("logs the 503 it answers when the API is not configured", async () => {
  const spy = errorLog();
  authApiOrigin.mockReturnValueOnce(null);
  const res = await forwardPrivateJson(getCart(), "cart");
  expect(res.status).toBe(503);
  expect(JSON.parse(logged(spy))).toMatchObject({
    event: "web.api_not_configured",
    route: "cart",
    requestId: (await res.json()).meta.requestId,
  });
});

it("passes the client address up and Retry-After back", async () => {
  const spy = errorLog();
  const upstream = vi.fn(() =>
    Promise.resolve(
      new Response("{}", { status: 429, headers: { "Retry-After": "30" } }),
    ),
  );
  vi.stubGlobal("fetch", upstream);
  const res = await forwardPrivateJson(
    new NextRequest(`${LOCAL_EMAIL_ORIGIN}/cart/api`, {
      headers: { ...signedIn, "x-forwarded-for": "203.0.113.1" },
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
  // A 4xx is the caller's problem, not a server failure.
  expect(spy).not.toHaveBeenCalled();
});

it("stops reading a body that passes the limit", async () => {
  const post = (body: string) =>
    new Request("http://127.0.0.1:3000", { method: "POST", body });
  expect(await readLimited(post("abcd"), 4)).toBe("abcd");
  expect(await readLimited(post("abcde"), 4)).toBeNull();
});

it("forwards an idempotency key only when it is a UUID", async () => {
  const upstream = vi.fn<typeof fetch>(() =>
    Promise.resolve(new Response("{}")),
  );
  vi.stubGlobal("fetch", upstream);
  const key = "22222222-2222-4222-8222-222222222222";
  for (const value of [key, "not-a-key", `${key}, ${key}`])
    await forwardPrivateJson(
      new NextRequest(`${LOCAL_EMAIL_ORIGIN}/admin/orders/api`, {
        method: "POST",
        headers: {
          ...signedIn,
          origin: LOCAL_EMAIL_ORIGIN,
          "content-type": "application/json",
          "idempotency-key": value,
        },
        body: "{}",
      }),
      "admin/orders/x/refunds",
    );
  expect(
    upstream.mock.calls.map(([, init]) =>
      new Headers(init!.headers).get("idempotency-key"),
    ),
  ).toEqual([key, null, null]);
});
