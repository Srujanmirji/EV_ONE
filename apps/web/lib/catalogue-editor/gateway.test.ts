import { NextRequest } from "next/server";
import { afterEach, beforeEach, it, expect, vi } from "vitest";
import { GET, POST } from "../../app/admin/catalogue/api/[[...path]]/route";
const sessionCookie = "__Secure-evone.session_token=synthetic.signature";
function localRequest(
  url: string,
  init?: ConstructorParameters<typeof NextRequest>[1],
) {
  const headers = new Headers(init?.headers);
  headers.set("host", "127.0.0.1:3000");
  return new NextRequest(url, { ...init, headers });
}
const url = "http://127.0.0.1:3000/admin/catalogue/api/drafts";
const context = { params: Promise.resolve({ path: ["drafts"] }) };
beforeEach(() => {
  for (const [key, value] of Object.entries({
    NODE_ENV: "development",
    CATALOGUE_EDITOR_ENABLED: "true",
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
it("keeps production/disabled routes off", async () => {
  vi.stubEnv("NODE_ENV", "production");
  expect((await GET(localRequest(url), context)).status).toBe(404);
  expect(fetch).not.toHaveBeenCalled();
});
it("rejects absent session cookie, cross-origin writes, remote targets and oversized bodies", async () => {
  expect((await GET(localRequest(url), context)).status).toBe(401);
  expect(
    (
      await POST(
        localRequest(url, {
          method: "POST",
          headers: {
            origin: "https://attacker.example",
            Cookie: sessionCookie,
            "Content-Type": "application/json",
          },
          body: "{}",
        }),
        context,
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
        localRequest(url, {
          method: "POST",
          headers: {
            Cookie: sessionCookie,
            origin: "http://127.0.0.1:3000",
            "Content-Type": "application/json",
          },
          body: "x".repeat(131073),
        }),
        context,
      )
    ).status,
  ).toBe(413);
  expect(fetch).not.toHaveBeenCalled();
});
it("forwards only the EVONE cookie and JSON to the fixed local API", async () => {
  const response = await POST(
    localRequest(url, {
      method: "POST",
      headers: {
        Authorization: "Bearer synthetic.token.value",
        Cookie: `${sessionCookie}; do-not-forward=synthetic`,
        origin: "http://127.0.0.1:3000",
        "Content-Type": "application/json",
      },
      body: "{}",
    }),
    context,
  );
  expect(response.status).toBe(200);
  expect(response.headers.get("Cache-Control")).toBe("no-store");
  const call = vi.mocked(fetch).mock.calls[0]!;
  expect(call[0]).toBe("http://127.0.0.1:4000/api/v1/admin/catalogue/drafts");
  expect(call[1]?.headers).toEqual({
    Cookie: sessionCookie,
    Origin: "http://127.0.0.1:3000",
    "Content-Type": "application/json",
    "X-Request-ID": expect.stringMatching(/^[0-9a-f-]{36}$/),
  });
  expect(call[1]?.redirect).toBe("error");
});
it("reports upstream outages without leaking error details", async () => {
  vi.mocked(fetch).mockRejectedValue(new Error("synthetic-secret"));
  const response = await GET(
    localRequest(url, {
      headers: { Cookie: sessionCookie },
    }),
    context,
  );
  expect(response.status).toBe(503);
  expect(await response.text()).not.toContain("synthetic-secret");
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
it("forwards the list filter and cursor to the API", async () => {
  await GET(
    localRequest(`${url}?status=IN_REVIEW&cursor=synthetic`, {
      headers: { Cookie: sessionCookie },
    }),
    context,
  );
  expect(vi.mocked(fetch).mock.calls[0]![0]).toBe(
    "http://127.0.0.1:4000/api/v1/admin/catalogue/drafts?status=IN_REVIEW&cursor=synthetic",
  );
});
