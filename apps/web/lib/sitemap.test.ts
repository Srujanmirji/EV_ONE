import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import sitemap from "../app/sitemap";

const ORIGIN = "http://127.0.0.1:3000";
const CURSOR = "00000000-0000-4000-8000-000000000001";

/** Two cursor pages of `items`, then none. */
const paged = (url: URL, items: (suffix: string) => object[]) => {
  const next = url.searchParams.get("cursor") ? null : CURSOR;
  return Response.json({
    data: items(next ? "one" : "two"),
    page: { nextCursor: next, hasMore: next !== null },
  });
};

const api = (request: Request) => {
  const url = new URL(request.url);
  if (url.pathname.endsWith("/brands")) return Response.json({ data: [] });
  if (url.pathname.endsWith("/models"))
    return paged(url, (n) => [
      { slug: `model-${n}`, isDemo: false, brand: { slug: "acme" } },
      { slug: `demo-model-${n}`, isDemo: true, brand: { slug: "acme" } },
    ]);
  if (url.pathname.endsWith("/listings"))
    return paged(url, (n) => [
      { slug: `listing-${n}`, isDemo: false },
      { slug: `demo-listing-${n}`, isDemo: true },
    ]);
  if (url.pathname.endsWith("/articles")) {
    const next = url.searchParams.get("cursor") ? null : CURSOR;
    return Response.json({
      data: {
        items: [
          {
            slug: next ? "demo-one" : "demo-two",
            publishedAt: "2026-12-01T00:00:00.000Z",
          },
        ],
        nextCursor: next,
      },
    });
  }
  return Response.json({
    data: {
      products: [
        { slug: "real-charger", isDemo: false },
        { slug: "demo-charger", isDemo: true },
      ],
      nextCursor: null,
      categories: [],
      vehicles: [],
    },
  });
};

const urls = async () => (await sitemap()).map((entry) => entry.url);

describe("sitemap", () => {
  beforeEach(() => {
    vi.stubEnv("API_BASE_URL", "http://127.0.0.1:4100");
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("lists every page of published articles and real products", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (request: Request) => api(request)),
    );
    const listed = await urls();
    expect(listed).toContain(`${ORIGIN}/news/demo-one`);
    expect(listed).toContain(`${ORIGIN}/news/demo-two`);
    expect(listed).toContain(`${ORIGIN}/accessories/real-charger`);
    expect(listed).not.toContain(`${ORIGIN}/accessories/demo-charger`);
  });

  it("lists models and used listings across pages, without demo records", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (request: Request) => api(request)),
    );
    const listed = await urls();
    for (const n of ["one", "two"]) {
      expect(listed).toContain(`${ORIGIN}/evs/acme/model-${n}`);
      expect(listed).toContain(`${ORIGIN}/used-evs/listing-${n}`);
    }
    expect(listed.some((url) => url.includes("demo-model"))).toBe(false);
    expect(listed.some((url) => url.includes("demo-listing"))).toBe(false);
  });

  it("stops after 50 pages of a list that never ends", async () => {
    const fetch = vi.fn(async (request: Request) => {
      const url = new URL(request.url);
      url.searchParams.delete("cursor"); // always answer "there is more"
      return api(new Request(url));
    });
    vi.stubGlobal("fetch", fetch);
    await sitemap();
    const calls = (path: string) =>
      fetch.mock.calls.filter(([r]) => new URL(r.url).pathname.endsWith(path))
        .length;
    expect(calls("/models")).toBe(50);
    expect(calls("/listings")).toBe(50);
  });

  it("keeps the static pages when the API is down", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("down")));
    vi.spyOn(console, "error").mockImplementation(() => {});
    const listed = await urls();
    expect(listed).toContain(`${ORIGIN}/news`);
    expect(listed).toContain(`${ORIGIN}/used-evs`);
    expect(listed.some((url) => url.includes("/news/"))).toBe(false);
    expect(listed.some((url) => url.includes("/used-evs/"))).toBe(false);
  });
});
