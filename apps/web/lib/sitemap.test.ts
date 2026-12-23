import { afterEach, describe, expect, it, vi } from "vitest";
import sitemap from "../app/sitemap";

const page = (slug: string, nextCursor: string | null) =>
  Response.json({
    data: {
      items: [{ slug, publishedAt: "2026-12-01T00:00:00.000Z" }],
      nextCursor,
    },
  });

const products = () =>
  Response.json({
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

const urls = async () => (await sitemap()).map((entry) => entry.url);

describe("sitemap", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("lists every page of published articles", async () => {
    vi.stubEnv("API_BASE_URL", "http://127.0.0.1:4100");
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(
          page("demo-one", "00000000-0000-4000-8000-000000000001"),
        )
        .mockResolvedValueOnce(page("demo-two", null))
        .mockResolvedValueOnce(products()),
    );
    const listed = await urls();
    expect(listed).toContain("http://127.0.0.1:3000/news/demo-one");
    expect(listed).toContain("http://127.0.0.1:3000/news/demo-two");
    expect(listed).toContain("http://127.0.0.1:3000/accessories/real-charger");
    expect(listed).not.toContain(
      "http://127.0.0.1:3000/accessories/demo-charger",
    );
  });

  it("keeps the static pages when the API is down", async () => {
    vi.stubEnv("API_BASE_URL", "http://127.0.0.1:4100");
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("down")));
    vi.spyOn(console, "error").mockImplementation(() => {});
    const listed = await urls();
    expect(listed).toContain("http://127.0.0.1:3000/news");
    expect(listed.some((url) => url.includes("/news/"))).toBe(false);
  });
});
