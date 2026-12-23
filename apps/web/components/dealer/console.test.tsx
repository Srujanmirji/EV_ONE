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
import { DealerConsole } from "./console";

const id = "27b7105e-4772-4827-b8a8-04b481e98d10";
const reply = (data: unknown, status = 200) =>
  Response.json({ data, meta: { requestId: id } }, { status });
const dealer = (role: "OWNER" | "STAFF", status = "APPROVED") => ({
  dealerId: id,
  displayName: "DEMO Motors",
  legalName: "DEMO Motors Private Limited",
  city: "DEMO City",
  status,
  reviewReason: null,
  verification: null,
  role,
});
const serve = (membership: unknown) =>
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      if (url === "/dealer/api/me") return reply([membership]);
      if (url.endsWith("/inventory"))
        return reply({ items: [], nextCursor: null });
      return reply({
        members: [
          {
            memberId: id,
            role: "STAFF",
            you: true,
            joinedAt: "2026-12-20T00:00:00.000Z",
          },
        ],
        invites: [],
      });
    }),
  );
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("shows a pending dealer no inventory tools and no verification claim", async () => {
  serve(dealer("OWNER", "PENDING"));
  render(<DealerConsole />);
  await screen.findByText(/Waiting for review/);
  expect(screen.queryByRole("button", { name: "Inventory" })).toBeNull();
  expect(screen.queryByText(/verified|Checked:/i)).toBeNull();
});

it("gives staff the team list without invite or remove controls", async () => {
  serve(dealer("STAFF"));
  render(<DealerConsole />);
  fireEvent.click(await screen.findByRole("button", { name: "Team" }));
  await waitFor(() => expect(screen.getByText(/You/)).toBeTruthy());
  expect(screen.queryByRole("button", { name: "Remove" })).toBeNull();
  expect(
    screen.queryByRole("button", { name: "Create invite code" }),
  ).toBeNull();
});

it("validates the application before sending it", async () => {
  serve(dealer("OWNER", "REJECTED"));
  render(<DealerConsole />);
  fireEvent.click(
    await screen.findByRole("button", { name: "Send application" }),
  );
  expect(
    screen.getByText("Enter a 10-digit Indian mobile number."),
  ).toBeTruthy();
  expect(fetch).toHaveBeenCalledTimes(1);
});
