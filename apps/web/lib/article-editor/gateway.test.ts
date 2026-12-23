import { NextRequest } from "next/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { GET, POST } from "../../app/admin/articles/api/[[...path]]/route";

const url = "http://127.0.0.1:3000/admin/articles/api";
const id = "7f088e6e-32fd-4086-af08-0aef72dabef2";
const call = (method: typeof GET, path: string[]) =>
  method(
    new NextRequest(url, {
      method: method === GET ? "GET" : "POST",
      headers: {
        host: "127.0.0.1:3000",
        origin: "http://127.0.0.1:3000",
        Cookie: "__Secure-evone-email-spike.session_token=synthetic.signature",
        "Content-Type": "application/json",
      },
      ...(method === GET ? {} : { body: "{}" }),
    }),
    { params: Promise.resolve({ path }) },
  );

beforeEach(() => {
  for (const [key, value] of Object.entries({
    NODE_ENV: "development",
    ARTICLE_EDITOR_ENABLED: "true",
    LOCAL_EMAIL_AUTH_ENABLED: "true",
    API_BASE_URL: "http://127.0.0.1:4000",
  }))
    vi.stubEnv(key, value);
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({})));
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it("is off in production and without the flag", async () => {
  vi.stubEnv("NODE_ENV", "production");
  expect((await call(GET, [])).status).toBe(404);
  vi.stubEnv("NODE_ENV", "development");
  vi.stubEnv("ARTICLE_EDITOR_ENABLED", undefined);
  expect((await call(GET, [])).status).toBe(404);
  expect(fetch).not.toHaveBeenCalled();
});
it("forwards only the editorial paths", async () => {
  expect((await call(GET, ["..", "products"])).status).toBe(404);
  expect((await call(POST, [id, "delete"])).status).toBe(404);
  expect(fetch).not.toHaveBeenCalled();
  expect((await call(POST, [id, "unpublish"])).status).toBe(200);
  expect(vi.mocked(fetch).mock.calls[0]![0]).toBe(
    `http://127.0.0.1:4000/api/v1/admin/articles/${id}/unpublish`,
  );
});
