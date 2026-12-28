// @vitest-environment jsdom
import React from "react";
import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ListingReviewSession } from "./session";

let query = "";
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(query),
}));

const id = "27b7105e-4772-4827-b8a8-04b481e98d10";
const calls = async (search: string) => {
  query = search;
  const fetched = vi.fn((url: string) =>
    Promise.resolve(Response.json({ authenticated: url.includes("session") })),
  );
  vi.stubGlobal("fetch", fetched);
  render(<ListingReviewSession />);
  await waitFor(() =>
    expect(fetched.mock.calls.length).toBeGreaterThanOrEqual(2),
  );
  await new Promise((resolve) => setTimeout(resolve, 0));
  return fetched.mock.calls.map(([url]) => url);
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("opens the listing named in the address", async () => {
  expect(await calls(`listing=${id}`)).toContain(`/admin/listings/api/${id}`);
});

it("ignores anything that is not a listing ID", async () => {
  expect(await calls("listing=../../dealers")).toEqual([
    "/auth/email/session",
    "/admin/listings/api",
  ]);
});
