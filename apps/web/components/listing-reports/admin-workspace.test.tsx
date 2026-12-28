// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ListingReportWorkspace } from "./admin-workspace";

afterEach(cleanup);

const id = "00000000-0000-4000-8000-000000000002";
const listingId = "00000000-0000-4000-8000-000000000003";
const item = {
  id,
  listingId,
  listingSlug: "demo-one",
  listingTitle: "DEMO Brand DEMO Model · DEMO Variant",
  category: "SCAM_OR_FRAUD",
  note: "DEMO synthetic note.",
  status: "OPEN",
  createdAt: "2026-12-25T00:00:00.000Z",
  triagedAt: null,
};
const list = (...items: object[]) => ({
  data: { items, nextCursor: null },
  meta: { requestId: "00000000-0000-4000-8000-000000000001" },
});

it("shows loading, then each report with a link to the review page", async () => {
  const request = vi.fn().mockResolvedValue(list(item));
  render(<ListingReportWorkspace request={request} />);
  expect(
    screen.getByRole("status", { name: "Loading listing reports" }),
  ).toBeTruthy();
  const link = await screen.findByRole("link", {
    name: "Open in listing review",
  });
  expect(link.getAttribute("href")).toBe(
    `/admin/listings?listing=${listingId}`,
  );
  expect(screen.getByText("It looks like a scam or fraud")).toBeTruthy();
  expect(screen.getByText("DEMO synthetic note.")).toBeTruthy();
  expect(request).toHaveBeenCalledWith("?status=OPEN");
});

it("says when a view is empty, and asks for that status", async () => {
  const request = vi.fn().mockResolvedValue(list());
  render(<ListingReportWorkspace request={request} />);
  await screen.findByText("No open reports");
  fireEvent.click(screen.getByRole("button", { name: "Dismissed" }));
  await screen.findByText("No dismissed reports");
  expect(request).toHaveBeenLastCalledWith("?status=DISMISSED");
});

it("offers a reload when the list cannot load", async () => {
  const request = vi
    .fn()
    .mockRejectedValueOnce(new Error("Request failed"))
    .mockResolvedValue(list());
  render(<ListingReportWorkspace request={request} />);
  fireEvent.click(await screen.findByRole("button", { name: "Reload list" }));
  await screen.findByText("No open reports");
});

it("records a decision and focuses the confirmation", async () => {
  const request = vi
    .fn()
    .mockResolvedValueOnce(list(item))
    .mockResolvedValueOnce({})
    .mockResolvedValue(list());
  render(<ListingReportWorkspace request={request} />);
  fireEvent.click(await screen.findByRole("button", { name: "Dismiss" }));
  const notice = await screen.findByText("Report dismissed.");
  await screen.findByText("No open reports");
  expect(request).toHaveBeenCalledWith(`/${id}/status`, {
    status: "DISMISSED",
  });
  await vi.waitFor(() => expect(document.activeElement).toBe(notice));
});
