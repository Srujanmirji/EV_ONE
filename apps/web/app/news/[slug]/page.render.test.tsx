// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import ArticlePage from "./page";

const load = vi.hoisted(() => vi.fn());
vi.mock("@/lib/articles", async (actual) => ({
  ...(await actual<typeof import("@/lib/articles")>()),
  loadArticle: load,
}));
afterEach(cleanup);

async function show(slug: string, correction: object) {
  load.mockResolvedValue({
    kind: "ok",
    article: {
      slug,
      title: "DEMO title",
      summary: "DEMO summary",
      category: "NEWS",
      byline: "DEMO desk",
      publishedAt: "2026-12-01T00:00:00.000Z",
      body: "DEMO body",
      citations: [],
      isDemo: true,
      ...correction,
    },
  });
  render(await ArticlePage({ params: Promise.resolve({ slug }) }));
}

it("shows what a correction changed, with its date", async () => {
  await show("demo-corrected", {
    correctedAt: "2026-12-20T00:00:00.000Z",
    correctionNote: "DEMO note",
  });
  expect(screen.getByText("DEMO note")).toBeTruthy();
  expect(screen.getByText("20 December 2026")).toBeTruthy();
  expect(screen.getByText(/1 min read/)).toBeTruthy();
});

it("shows no correction on an uncorrected article", async () => {
  await show("demo-plain", { correctedAt: null, correctionNote: null });
  expect(screen.queryByText("What we corrected")).toBeNull();
});
