import { NextRequest } from "next/server";
import { afterEach, beforeEach, it, expect, vi } from "vitest";
import { GET, POST, DELETE } from "../../app/sell/api/[[...path]]/route";

const sessionCookie = "__Secure-evone.session_token=synthetic.signature";
function localRequest(
  url: string,
  init?: ConstructorParameters<typeof NextRequest>[1],
) {
  const headers = new Headers(init?.headers);
  headers.set("host", "127.0.0.1:3000");
  return new NextRequest(url, { ...init, headers });
}
const listingId = "27b7105e-4772-4827-b8a8-04b481e98d10";
const photoId = "27b7105e-4772-4827-b8a8-04b481e98d11";
const url = "http://127.0.0.1:3000/sell/api/seller/listings";
const context = { params: Promise.resolve({ path: ["seller", "listings"] }) };

beforeEach(() => {
  for (const [key, value] of Object.entries({
    NODE_ENV: "development",
    LOCAL_SELL_ENABLED: "true",
    LOCAL_EMAIL_AUTH_ENABLED: "true",
    API_BASE_URL: "http://127.0.0.1:4000",
  }))
    vi.stubEnv(key, value);
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValue(
        Response.json({ data: {}, meta: { requestId: "synthetic" } }),
      ),
  );
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it("keeps production/disabled routes off and blocks non-allowlisted paths", async () => {
  vi.stubEnv("NODE_ENV", "production");
  expect((await GET(localRequest(url), context)).status).toBe(404);
  vi.stubEnv("NODE_ENV", "development");
  expect(
    (
      await GET(localRequest("http://127.0.0.1:3000/sell/api/admin/drafts"), {
        params: Promise.resolve({ path: ["admin", "drafts"] }),
      })
    ).status,
  ).toBe(404);
  expect(fetch).not.toHaveBeenCalled();
});

it("rejects absent session cookie, cross-origin writes, remote targets and oversized bodies", async () => {
  expect((await GET(localRequest(url), context)).status).toBe(401);
  expect(
    (
      await POST(
        localRequest("http://127.0.0.1:3000/sell/api/listings", {
          method: "POST",
          headers: {
            origin: "https://attacker.example",
            Cookie: sessionCookie,
            "Content-Type": "application/json",
          },
          body: "{}",
        }),
        { params: Promise.resolve({ path: ["listings"] }) },
      )
    ).status,
  ).toBe(403);
  vi.stubEnv("API_BASE_URL", "https://attacker.example");
  expect(
    (
      await GET(
        localRequest(url, {
          headers: { Cookie: sessionCookie },
        }),
        context,
      )
    ).status,
  ).toBe(503);
  vi.stubEnv("API_BASE_URL", "http://127.0.0.1:4000");
  expect(
    (
      await POST(
        localRequest("http://127.0.0.1:3000/sell/api/listings", {
          method: "POST",
          headers: {
            Cookie: sessionCookie,
            origin: "http://127.0.0.1:3000",
            "Content-Type": "application/json",
          },
          body: "x".repeat(131073),
        }),
        { params: Promise.resolve({ path: ["listings"] }) },
      )
    ).status,
  ).toBe(413);
  expect(fetch).not.toHaveBeenCalled();
});

it("forwards only the EVONE cookie and JSON for allowed listing/media/catalogue routes", async () => {
  const response = await DELETE(
    localRequest(
      `http://127.0.0.1:3000/sell/api/listings/${listingId}/media/${photoId}`,
      {
        method: "DELETE",
        headers: {
          Authorization: "Bearer synthetic.token.value",
          Cookie: `${sessionCookie}; do-not-forward=synthetic`,
          origin: "http://127.0.0.1:3000",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ version: 2 }),
      },
    ),
    {
      params: Promise.resolve({
        path: ["listings", listingId, "media", photoId],
      }),
    },
  );
  expect(response.status).toBe(200);
  expect(response.headers.get("Cache-Control")).toBe("no-store");
  const call = vi.mocked(fetch).mock.calls[0]!;
  expect(call[0]).toBe(
    `http://127.0.0.1:4000/api/v1/listings/${listingId}/media/${photoId}`,
  );
  expect(call[1]?.headers).toEqual({
    Cookie: sessionCookie,
    Origin: "http://127.0.0.1:3000",
    "Content-Type": "application/json",
    "X-Request-ID": expect.stringMatching(/^[0-9a-f-]{36}$/),
  });
  expect(call[1]?.redirect).toBe("error");
});

it("relays only the EVONE session cookie and requires a same-origin write", async () => {
  const post = (origin?: string) =>
    POST(
      localRequest("http://127.0.0.1:3000/sell/api/listings", {
        method: "POST",
        headers: {
          host: "127.0.0.1:3000",
          ...(origin ? { origin } : {}),
          cookie:
            "__Secure-evone.session_token=synthetic.signature; unrelated=ignored",
          Authorization: "Bearer synthetic.legacy.token",
          "content-type": "application/json",
        },
        body: "{}",
      }),
      { params: Promise.resolve({ path: ["listings"] }) },
    );
  expect((await post()).status).toBe(403);
  expect((await post("http://example.test")).status).toBe(403);
  expect(fetch).not.toHaveBeenCalled();
  expect((await post("http://127.0.0.1:3000")).status).toBe(200);
  expect(vi.mocked(fetch).mock.calls[0]?.[1]?.headers).toEqual({
    Cookie: "__Secure-evone.session_token=synthetic.signature",
    Origin: "http://127.0.0.1:3000",
    "Content-Type": "application/json",
    "X-Request-ID": expect.stringMatching(/^[0-9a-f-]{36}$/),
  });
});

it("refuses a bearer-only request and a non-loopback host", async () => {
  expect(
    (
      await GET(
        localRequest(url, {
          headers: { Authorization: "Bearer synthetic.legacy.token" },
        }),
        context,
      )
    ).status,
  ).toBe(401);
  expect(
    (
      await GET(
        new NextRequest(url, {
          headers: { host: "example.test", Cookie: sessionCookie },
        }),
        context,
      )
    ).status,
  ).toBe(404);
  expect(fetch).not.toHaveBeenCalled();
});

it("exposes only the dealer list, and only while dealers are enabled", async () => {
  const dealer = localRequest("http://127.0.0.1:3000/sell/api/dealer/me", {
    headers: { cookie: sessionCookie },
  });
  const path = { params: Promise.resolve({ path: ["dealer", "me"] }) };
  expect((await GET(dealer, path)).status).toBe(404);
  vi.stubEnv("DEALERS_ENABLED", "true");
  expect((await GET(dealer, path)).status).toBe(200);
  expect(
    (
      await POST(
        localRequest("http://127.0.0.1:3000/sell/api/dealer/me", {
          method: "POST",
        }),
        path,
      )
    ).status,
  ).toBe(404);
});
