import { describe, expect, it, vi } from "vitest";
import {
  loadArticle,
  loadArticles,
  newsHref,
  readingMinutes,
} from "./articles";

const apiOrigin = "http://127.0.0.1:4000";
const respond = (status: number) =>
  vi.fn().mockResolvedValue(Response.json({}, { status }));

describe("article loaders", () => {
  it("rejects bad filters and slugs without calling the API", async () => {
    const fetch = vi.fn();
    expect(
      (await loadArticles({ category: "NOPE" }, { apiOrigin, fetch })).kind,
    ).toBe("invalid-filters");
    expect((await loadArticle("../x", { apiOrigin, fetch })).kind).toBe(
      "not-found",
    );
    expect(fetch).not.toHaveBeenCalled();
  });
  it("separates missing from unavailable", async () => {
    expect(
      (await loadArticle("demo", { apiOrigin, fetch: respond(404) })).kind,
    ).toBe("not-found");
    expect(
      (await loadArticle("demo", { apiOrigin, fetch: respond(503) })).kind,
    ).toBe("unavailable");
  });
  it("keeps filters in links", () => {
    expect(newsHref({ category: "GUIDE" })).toBe("/news?category=GUIDE");
    expect(newsHref({})).toBe("/news");
  });
  it("sends a search, ignoring one too short to run", async () => {
    const fetch = respond(503);
    await loadArticles({ q: " range " }, { apiOrigin, fetch });
    expect(new URL(fetch.mock.calls[0]![0].url).searchParams.get("q")).toBe(
      "range",
    );
    await loadArticles({ q: " a " }, { apiOrigin, fetch });
    expect(new URL(fetch.mock.calls[1]![0].url).search).toBe("");
    expect(newsHref({ q: "a&b", category: "NEWS" })).toBe(
      "/news?q=a%26b&category=NEWS",
    );
  });
  it("estimates reading time, never below a minute", () => {
    expect(readingMinutes("short")).toBe(1);
    expect(readingMinutes("word\n\n".repeat(401))).toBe(3);
  });
});
