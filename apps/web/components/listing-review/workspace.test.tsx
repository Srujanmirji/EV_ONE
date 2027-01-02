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
import { focusWhen } from "@/lib/testing/focus-when";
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
const detail = (status = "PENDING_REVIEW", extra: object = {}) =>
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
    ...extra,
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

const REASON = "Reported as already sold elsewhere";
const publishedApi = () =>
  vi.fn<ReviewRequest>().mockImplementation((path, body) => {
    if (body) return Promise.resolve(detail("ARCHIVED"));
    if (path === "" || path.startsWith("?"))
      return Promise.resolve(queue(path === ""));
    return Promise.resolve(detail("PUBLISHED"));
  });
const openPublished = async () => {
  await screen.findByText("No listings waiting for review");
  fireEvent.click(screen.getByRole("button", { name: "Published" }));
  await open();
  return (await screen.findByLabelText(
    /Reason for taking it down/,
  )) as HTMLInputElement;
};
const takeDown = () =>
  fireEvent.click(screen.getByRole("button", { name: "Take down listing" }));
const writes = (request: ReturnType<typeof publishedApi>) =>
  request.mock.calls.filter(([, body]) => body);

it("shows progress while the queue loads", () => {
  render(
    <ReviewWorkspace
      request={vi.fn<ReviewRequest>().mockReturnValue(new Promise(() => {}))}
    />,
  );
  expect(screen.getByRole("status", { name: /Loading the review/ }));
});

it("lists published listings on request and moves focus to them", async () => {
  const request = publishedApi();
  render(<ReviewWorkspace request={request} />);
  await screen.findByText("No listings waiting for review");
  fireEvent.click(screen.getByRole("button", { name: "Published" }));
  await screen.findByRole("button", { name: /DEMO Scooter/ });
  expect(request).toHaveBeenLastCalledWith("?status=PUBLISHED");
  await waitFor(() =>
    expect(document.activeElement).toBe(
      screen.getByRole("heading", { name: "Published" }),
    ),
  );
});

it("keeps old rows off a view that failed to load, then retries it", async () => {
  const request = api();
  render(<ReviewWorkspace request={request} />);
  await screen.findByRole("button", { name: /DEMO Scooter/ });
  request.mockRejectedValueOnce(new Error("Private API is unavailable."));
  fireEvent.click(screen.getByRole("button", { name: "Published" }));
  await screen.findByText("Private API is unavailable.");
  expect(screen.queryByRole("button", { name: /DEMO Scooter/ })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Retry" }));
  await waitFor(() =>
    expect(request).toHaveBeenLastCalledWith("?status=PUBLISHED"),
  );
});

it("takes a listing down only after a reason and a confirmation", async () => {
  const request = publishedApi();
  render(<ReviewWorkspace request={request} />);
  const reason = await openPublished();
  takeDown();
  await screen.findByText(/at least 10 characters/, { selector: "[id]" });
  expect(screen.queryByRole("button", { name: /Confirm/ })).toBeNull();

  fireEvent.change(reason, { target: { value: REASON } });
  takeDown();
  await waitFor(() =>
    expect(document.activeElement?.textContent).toMatch(/Take down this/),
  );
  expect(writes(request)).toEqual([]);
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  await waitFor(() => expect(document.activeElement).toBe(reason));
  expect(reason.value).toBe(REASON);

  takeDown();
  fireEvent.click(screen.getByRole("button", { name: "Confirm take-down" }));
  const notice = await screen.findByText(/Listing taken down/);
  expect(writes(request)).toEqual([
    [`/${id}/take-down`, { version: 5, reason: REASON }],
  ]);
  await waitFor(() => expect(document.activeElement).toBe(notice));
  expect(screen.queryByLabelText(/Reason/)).toBeNull();
  expect(request).toHaveBeenLastCalledWith("?status=PUBLISHED");
});

it("keeps the takedown reason when the listing changed", async () => {
  const request = publishedApi();
  render(<ReviewWorkspace request={request} />);
  const reason = await openPublished();
  fireEvent.change(reason, { target: { value: REASON } });
  takeDown();
  request.mockRejectedValueOnce(new Error("This listing changed."));
  fireEvent.click(screen.getByRole("button", { name: "Confirm take-down" }));
  await screen.findByText("This listing changed.");
  expect(reason.value).toBe(REASON);
});

it("shows duplicate hints, the declaration and a past takedown", async () => {
  const other = "5b0c0a2e-6a53-4c0e-9a0a-9d8f1a2b3c4d";
  const request = api();
  request.mockImplementation((path) =>
    Promise.resolve(
      path === ""
        ? queue()
        : detail("PENDING_REVIEW", {
            declaration: { version: "v1", declaredAt: at },
            possibleDuplicates: [
              {
                id: other,
                slug: "demo-other",
                status: "PUBLISHED",
                city: "DEMO Town",
                odometerKm: 400,
                year: 2024,
              },
            ],
            reviews: [
              { decision: "TAKE_DOWN", reason: REASON, reviewerId: id, at },
            ],
          }),
    ),
  );
  render(<ReviewWorkspace request={request} />);
  await open();
  await screen.findByText(/Seller declaration.*v1/);
  expect(screen.getByText("Taken down")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: /DEMO Town/ }));
  await waitFor(() => expect(request).toHaveBeenLastCalledWith(`/${other}`));
});

it("opens the linked listing and focuses it", async () => {
  const request = api();
  render(<ReviewWorkspace request={request} initialListing={id} />);
  const heading = await screen.findByRole("heading", { name: "DEMO Scooter" });
  expect(request).toHaveBeenCalledWith(`/${id}`);
  await waitFor(() => expect(document.activeElement).toBe(heading));
});

it("keeps the queue usable when the linked listing is gone", async () => {
  const request = vi
    .fn<ReviewRequest>()
    .mockImplementation((path) =>
      path === ""
        ? Promise.resolve(queue())
        : Promise.reject(new Error("Listing not found")),
    );
  render(<ReviewWorkspace request={request} initialListing={id} />);
  await screen.findByText(/linked listing could not be opened/);
  await screen.findByRole("button", { name: /DEMO Scooter/ });
});

it("has focus on the linked listing as soon as it is shown", async () => {
  const heading = () => screen.queryByRole("heading", { name: "DEMO Scooter" });
  const seen = focusWhen(heading);
  render(<ReviewWorkspace request={api()} initialListing={id} />);
  expect(await seen).toBe(heading());
});
