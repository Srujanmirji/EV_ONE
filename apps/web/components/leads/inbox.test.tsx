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
import { SellerInbox } from "./inbox";

const id = "27b7105e-4772-4827-b8a8-04b481e98d10";
const envelope = (data: unknown) =>
  Response.json({ data, meta: { requestId: id } });
const lead = (status = "NOTIFIED", phone: string | null = "9000000000") => ({
  id,
  listingId: id,
  vehicle: "DEMO Scooter",
  message: "DEMO: is this still available?",
  email: phone ? null : status === "CLOSED" ? null : "buyer@example.test",
  phone,
  status,
  createdAt: "2026-12-16T06:00:00.000Z",
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
function stub(...responses: Response[]) {
  const mock = vi.fn();
  for (const response of responses) mock.mockResolvedValueOnce(response);
  vi.stubGlobal("fetch", mock);
  return mock;
}

it("shows an empty state when there are no enquiries", async () => {
  stub(envelope([]));
  render(<SellerInbox />);
  expect(await screen.findByText("No enquiries yet")).toBeTruthy();
});

it("shows the message and a call link, and closes a lead", async () => {
  const mock = stub(
    envelope([lead()]),
    envelope({}),
    envelope([lead("CLOSED", null)]),
  );
  render(<SellerInbox />);
  expect(
    (await screen.findByRole("link", { name: /9000000000/ })).getAttribute(
      "href",
    ),
  ).toBe("tel:+919000000000");
  fireEvent.click(screen.getByRole("button", { name: "Close" }));
  await waitFor(() => expect(screen.getByText("Closed")).toBeTruthy());
  expect(mock).toHaveBeenNthCalledWith(
    2,
    `/seller/enquiries/api/${id}/status`,
    expect.objectContaining({ body: JSON.stringify({ action: "CLOSE" }) }),
  );
  expect(screen.queryByRole("link", { name: /9000000000/ })).toBeNull();
});

it("links the buyer's shared email", async () => {
  stub(envelope([lead("NOTIFIED", null)]));
  render(<SellerInbox />);
  expect(
    (await screen.findByRole("link", { name: /example/ })).getAttribute("href"),
  ).toBe("mailto:buyer@example.test");
});

it("asks before blocking a buyer", async () => {
  const mock = stub(envelope([lead()]), envelope({}), envelope([]));
  render(<SellerInbox />);
  fireEvent.click(await screen.findByRole("button", { name: "Block buyer" }));
  expect(mock).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole("button", { name: "Confirm block" }));
  expect(await screen.findByText("No enquiries yet")).toBeTruthy();
});

it("offers a retry when the inbox cannot load", async () => {
  stub(
    Response.json(
      {
        error: { code: "SERVICE_UNAVAILABLE", message: "DEMO outage" },
        meta: { requestId: id },
      },
      { status: 503 },
    ),
    envelope([]),
  );
  render(<SellerInbox />);
  fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
  expect(await screen.findByText("No enquiries yet")).toBeTruthy();
});
