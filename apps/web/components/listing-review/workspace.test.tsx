// @vitest-environment jsdom
import React from "react";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ReviewWorkspace, type ReviewRequest } from "./workspace";

const id = "27b7105e-4772-4827-b8a8-04b481e98d10";
const at = "2026-11-04T06:00:00.000Z";
const envelope = (data: unknown) => ({ data, meta: { requestId: id } });
const queue = (empty = false) =>
  envelope({
    items: empty
      ? []
      : [
          {
            id,
            version: 4,
            vehicle: "DEMO Scooter",
            city: "DEMO City",
            submittedAt: at,
          },
        ],
    nextCursor: null,
  });
const detail = (status = "PENDING_REVIEW") =>
  envelope({
    id,
    version: status === "PENDING_REVIEW" ? 4 : 5,
    status,
    updatedAt: at,
    vehicle: "DEMO Scooter",
    year: 2024,
    odometerKm: 123,
    city: "DEMO City",
    askingPricePaise: "25000000",
    ownershipCount: 1,
    conditionNotes: "DEMO synthetic condition.",
    photos: ["DEMO front photo"],
    history: [{ version: 4, toStatus: "PENDING_REVIEW", actorId: id, at }],
    reviews: [],
  });
const api = () =>
  vi.fn<ReviewRequest>().mockImplementation((path, body) => {
    if (body) return Promise.resolve(detail("PUBLISHED"));
    return Promise.resolve(path === "" ? queue() : detail());
  });
const open = async () =>
  fireEvent.click(await screen.findByRole("button", { name: /DEMO Scooter/ }));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it("shows the empty state when nothing is waiting", async () => {
  render(
    <ReviewWorkspace
      request={vi.fn<ReviewRequest>().mockResolvedValue(queue(true))}
    />,
  );
  await screen.findByText("No listings waiting for review");
});

it("offers a retry when the queue cannot load", async () => {
  const request = vi
    .fn<ReviewRequest>()
    .mockRejectedValueOnce(new Error("Private API is unavailable."))
    .mockResolvedValue(queue());
  render(<ReviewWorkspace request={request} />);
  fireEvent.click(await screen.findByRole("button", { name: "Retry" }));
  await screen.findByRole("button", { name: /DEMO Scooter/ });
});

it("approves the exact revision that was shown", async () => {
  const request = api();
  render(<ReviewWorkspace request={request} />);
  await open();
  fireEvent.click(await screen.findByRole("button", { name: /Approve/ }));
  await waitFor(() =>
    expect(request).toHaveBeenCalledWith(`/${id}/approve`, { version: 4 }),
  );
  await screen.findByText(/Listing approved/);
  expect(screen.queryByRole("button", { name: /Approve/ })).toBeNull();
});

it("will not send a rejection without a usable reason", async () => {
  const request = api();
  render(<ReviewWorkspace request={request} />);
  await open();
  fireEvent.change(await screen.findByLabelText(/Reason/), {
    target: { value: "short" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Reject" }));
  await screen.findByText(/at least 10 characters/, { selector: "[id]" });
  expect(request.mock.calls.filter(([, body]) => body)).toEqual([]);
  fireEvent.change(screen.getByLabelText(/Reason/), {
    target: { value: "Odometer photo is unreadable" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Reject" }));
  await waitFor(() =>
    expect(request).toHaveBeenCalledWith(`/${id}/reject`, {
      version: 4,
      reason: "Odometer photo is unreadable",
    }),
  );
});

it("keeps the typed reason when the decision conflicts", async () => {
  const request = api();
  render(<ReviewWorkspace request={request} />);
  await open();
  const reason = await screen.findByLabelText(/Reason/);
  fireEvent.change(reason, {
    target: { value: "Odometer photo is unreadable" },
  });
  request.mockRejectedValueOnce(new Error("This listing changed."));
  fireEvent.click(screen.getByRole("button", { name: "Reject" }));
  await screen.findByText("This listing changed.");
  expect((screen.getByLabelText(/Reason/) as HTMLInputElement).value).toBe(
    "Odometer photo is unreadable",
  );
});

it("drops the previous listing when opening another one fails", async () => {
  const request = api();
  render(<ReviewWorkspace request={request} />);
  await open();
  await screen.findByRole("button", { name: /Approve/ });
  request.mockRejectedValueOnce(new Error("Private API is unavailable."));
  fireEvent.click(screen.getAllByRole("button", { name: /DEMO Scooter/ })[0]!);
  await screen.findByText("Private API is unavailable.");
  expect(screen.queryByRole("button", { name: /Approve/ })).toBeNull();
});
