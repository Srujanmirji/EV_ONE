import { afterEach, expect, it, vi } from "vitest";
import { GET } from "./route";

const photoId = "123e4567-e89b-42d3-a456-426614174000";
const get = (kind: string, slug = "demo-item", id = photoId) =>
  GET(new Request("http://web.test"), {
    params: Promise.resolve({ kind, slug, photoId: id }),
  });
const upstream = (status = 200, type = "image/webp") => {
  const fetch = vi
    .fn()
    .mockResolvedValue(
      new Response("bytes", { status, headers: { "Content-Type": type } }),
    );
  vi.stubGlobal("fetch", fetch);
  vi.stubEnv("API_BASE_URL", "http://127.0.0.1:4000");
  return fetch;
};
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it("relays a photo without caching it", async () => {
  const fetch = upstream();
  const response = await get("products");
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  expect(await response.text()).toBe("bytes");
  expect(String(fetch.mock.calls[0]![0])).toBe(
    `http://127.0.0.1:4000/api/v1/products/demo-item/photos/${photoId}`,
  );
});

it("never calls the API for another path or malformed input", async () => {
  const fetch = upstream();
  for (const response of [
    await get("admin"),
    await get("used-evs", "../admin"),
    await get("used-evs", "demo-item", "not-a-uuid"),
  ])
    expect(response.status).toBe(404);
  expect(fetch).not.toHaveBeenCalled();
});

it("passes on denial and hides every other upstream response", async () => {
  upstream(404, "application/json");
  expect((await get("used-evs")).status).toBe(404);
  upstream(200, "text/html");
  const response = await get("used-evs");
  expect(response.status).toBe(503);
  expect(await response.text()).toBe("");
});
