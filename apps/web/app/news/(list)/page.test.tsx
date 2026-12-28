// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import NewsPage from "./page";

const load = vi.hoisted(() => vi.fn());
vi.mock("@/lib/articles", async (actual) => ({
  ...(await actual<typeof import("@/lib/articles")>()),
  loadArticles: load,
}));
afterEach(cleanup);

const item = (n: number) => ({
  slug: `demo-${n}`,
  title: `DEMO story ${n}`,
  summary: "DEMO summary",
  category: "NEWS",
  byline: "DEMO desk",
  publishedAt: "2026-12-01T00:00:00.000Z",
  correctedAt: null,
  isDemo: true,
});

async function show(filters: object, items = [item(1), item(2)]) {
  load.mockResolvedValue({ kind: "ok", filters, items, nextCursor: null });
  render(await NewsPage({ searchParams: Promise.resolve({}) }));
}

it("features the latest story once on the unfiltered first page", async () => {
  await show({});
  expect(screen.getByText("Latest story")).toBeTruthy();
  expect(screen.getAllByRole("link", { name: "DEMO story 1" })).toHaveLength(1);
  expect(screen.getByRole("link", { name: "DEMO story 2" })).toBeTruthy();
});

it.each([{ q: "range" }, { category: "NEWS" }, { cursor: "x" }])(
  "features nothing with %o",
  async (filters) => {
    await show(filters);
    expect(screen.queryByText("Latest story")).toBeNull();
  },
);

it("keeps the search in the form and offers to clear an empty result", async () => {
  await show({ q: "range", category: "NEWS" }, []);
  const box = screen.getByLabelText("Search articles") as HTMLInputElement;
  expect(box.value).toBe("range");
  expect(new FormData(box.form!).get("category")).toBe("NEWS");
  expect(screen.getByText("No articles match your search")).toBeTruthy();
  expect(
    screen.getByRole("link", { name: "Clear search" }).getAttribute("href"),
  ).toBe("/news?category=NEWS");
});
