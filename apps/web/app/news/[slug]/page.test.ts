import { expect, it, vi } from "vitest";
import { generateMetadata } from "./page";

// Publishing switched on, so that only the record decides.
vi.mock("@/lib/site", async (actual) => ({
  ...(await actual<typeof import("@/lib/site")>()),
  INDEXING_ENABLED: true,
}));
const load = vi.hoisted(() => vi.fn());
vi.mock("@/lib/articles", async (actual) => ({
  ...(await actual<typeof import("@/lib/articles")>()),
  loadArticle: load,
}));

const article = (isDemo: boolean) => ({
  kind: "ok",
  article: {
    title: "DEMO title",
    summary: "DEMO summary",
    byline: "DEMO desk",
    publishedAt: "2026-12-01T00:00:00.000Z",
    correctedAt: null,
    isDemo,
  },
});

it.each([
  ["a real article", article(false), true],
  ["a demo article", article(true), false],
  ["an unavailable article", { kind: "unavailable" }, false],
])("sets indexing for %s", async (_, result, index) => {
  load.mockResolvedValue(result);
  const meta = await generateMetadata({
    params: Promise.resolve({ slug: "demo" }),
  });
  expect(meta.robots).toEqual({ index, follow: index });
});
