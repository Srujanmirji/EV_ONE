// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import ComparePage from "./page";

const load = vi.hoisted(() => vi.fn());
vi.mock("@/lib/compare", async (actual) => ({
  ...(await actual<typeof import("@/lib/compare")>()),
  loadComparison: load,
}));
afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

it.each([
  ["not-found", "[]"],
  // A passing outage must not cost the visitor their selection.
  ["unavailable", '["a","b"]'],
])("leaves the right tray behind a %s comparison", async (kind, tray) => {
  window.localStorage.setItem("evone.compare", '["a","b"]');
  load.mockResolvedValue({ kind, ids: ["a", "b"] });
  render(await ComparePage({ searchParams: Promise.resolve({ ids: "a,b" }) }));
  expect(window.localStorage.getItem("evone.compare")).toBe(tray);
  // Emptying the tray is said, never silent.
  expect(document.body.textContent.includes("selection was cleared")).toBe(
    kind === "not-found",
  );
});
