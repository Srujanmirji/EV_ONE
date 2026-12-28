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
import { DealerReviewQueue } from "./review";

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

const other = "9d0c2f0a-51a5-4b6e-9d55-2f0f6a3f4b10";
const paged = (data: unknown[], nextCursor: string | null = null) =>
  Response.json({ data, meta: { requestId: id, nextCursor } });
const listing = (status: string) => ({
  listingId: id,
  slug: "demo-listing",
  vehicle: "DEMO Vehicle",
  status,
  version: 3,
  year: 2024,
  city: "DEMO City",
  askingPricePaise: null,
  updatedAt: "2026-12-20T00:00:00.000Z",
  mine: false,
  sellerActive: true,
});
const lead = (status: string, vehicle = "DEMO Vehicle") => ({
  id,
  listingId: id,
  vehicle,
  message: "DEMO message.",
  email: null,
  phone: null,
  status,
  createdAt: "2026-12-20T00:00:00.000Z",
});
/** Answers the membership call itself and hands every other request to `route`. */
const api = (route: (url: string, body: string | undefined) => Response) => {
  const fetch = vi.fn(async (url: string, init?: RequestInit) =>
    url === "/dealer/api/me"
      ? reply([dealer("OWNER")])
      : route(url, init?.body as string | undefined),
  );
  vi.stubGlobal("fetch", fetch);
  return fetch;
};
const inventory = (items: unknown[], nextCursor: string | null = null) =>
  reply({ items, nextCursor });
const open = async (tab: string) =>
  fireEvent.click(await screen.findByRole("button", { name: tab }));
const button = (name: string) => screen.queryByRole("button", { name });

it("moves a lead to in progress and then to closed", async () => {
  let status = "NEW";
  const fetch = api((url, body) => {
    if (url.endsWith("/inventory")) return inventory([]);
    if (!body) return paged([lead(status)]);
    status = body.includes("CLOSE") ? "CLOSED" : "ACKNOWLEDGED";
    return reply(lead(status));
  });
  render(<DealerConsole />);
  await open("Leads");
  fireEvent.click(
    await screen.findByRole("button", { name: "Mark in progress" }),
  );
  expect(await screen.findByText("In progress")).toBeTruthy();
  expect(button("Mark in progress")).toBeNull();
  await waitFor(() =>
    expect(button("Close")?.hasAttribute("disabled")).toBe(false),
  );
  fireEvent.click(button("Close")!);
  expect(await screen.findByText("Closed")).toBeTruthy();
  expect(button("Close")).toBeNull();
  expect(fetch).toHaveBeenCalledWith(
    `/dealer/api/${id}/enquiries/${id}/status`,
    expect.objectContaining({ body: '{"action":"CLOSE"}' }),
  );
});

it("archives a listing after the question is confirmed", async () => {
  vi.stubGlobal(
    "confirm",
    vi.fn(() => true),
  );
  let status = "PUBLISHED";
  const fetch = api((_url, body) => {
    if (!body) return inventory([listing(status)]);
    status = "ARCHIVED";
    return reply(listing(status));
  });
  render(<DealerConsole />);
  fireEvent.click(await screen.findByRole("button", { name: "Archive" }));
  expect(
    await screen.findByText("ARCHIVED", { selector: "span" }),
  ).toBeTruthy();
  expect(button("Archive")).toBeNull();
  expect(fetch).toHaveBeenCalledWith(
    `/dealer/api/${id}/inventory/${id}/status`,
    expect.objectContaining({ body: '{"version":3,"action":"ARCHIVE"}' }),
  );
});

it("shows a new invite code once and drops a revoked invite", async () => {
  const expiresAt = "2026-12-30T00:00:00.000Z";
  let invites: unknown[] = [];
  api((url) => {
    if (url.endsWith("/inventory")) return inventory([]);
    if (url.endsWith("/team")) return reply({ members: [], invites });
    if (url.endsWith("/revoke")) {
      invites = [];
      return reply({ done: true });
    }
    invites = [{ inviteId: other, role: "STAFF", expiresAt }];
    return reply({
      inviteId: other,
      code: "DEMO-invite-code",
      role: "STAFF",
      expiresAt,
    });
  });
  render(<DealerConsole />);
  await open("Team");
  fireEvent.click(
    await screen.findByRole("button", { name: "Create invite code" }),
  );
  expect(await screen.findByText("DEMO-invite-code")).toBeTruthy();
  fireEvent.click(await screen.findByRole("button", { name: "Revoke" }));
  await waitFor(() => expect(screen.queryByText(/Unused staff/)).toBeNull());
});

it("offers 'Add listing' only while selling is on", async () => {
  api(() => inventory([]));
  render(<DealerConsole />);
  await screen.findByText("No dealer listings yet");
  expect(screen.queryByRole("link", { name: "Add listing" })).toBeNull();
  expect(screen.queryByText(/sell wizard/)).toBeNull();
  cleanup();
  render(<DealerConsole selling />);
  await screen.findByText("No dealer listings yet");
  expect(
    screen.getByRole("link", { name: "Add listing" }).getAttribute("href"),
  ).toBe("/sell");
});

it("shows loading between inventory pages and restarts on a new status", async () => {
  const fetch = api((url) =>
    url.includes("cursor=")
      ? inventory([])
      : url.includes("status=")
        ? inventory([])
        : inventory([listing("PUBLISHED")], other),
  );
  render(<DealerConsole />);
  const next = await screen.findByRole("button", { name: "Next page" });
  next.focus();
  fireEvent.click(next);
  expect(
    screen.getByRole("status", { name: "Loading inventory" }),
  ).toBeTruthy();
  expect(screen.queryByText("DEMO Vehicle")).toBeNull();
  // The button left with its page: focus stays in the list, not on the body.
  expect(document.activeElement).not.toBe(document.body);
  await screen.findByText("No listings here");
  expect(fetch).toHaveBeenLastCalledWith(
    `/dealer/api/${id}/inventory?cursor=${other}`,
    expect.anything(),
  );
  fireEvent.change(screen.getByLabelText("Status"), {
    target: { value: "SOLD" },
  });
  await waitFor(() =>
    expect(fetch).toHaveBeenLastCalledWith(
      `/dealer/api/${id}/inventory?status=SOLD`,
      expect.anything(),
    ),
  );
  await screen.findByText("No listings here");
  expect(button("First page")).toBeNull();
});

it("pages older leads with the cursor from meta", async () => {
  api((url) =>
    url.endsWith("/inventory")
      ? inventory([])
      : url.includes("?cursor=")
        ? paged([lead("NEW", "DEMO Older")])
        : paged([lead("NEW")], other),
  );
  render(<DealerConsole />);
  await open("Leads");
  fireEvent.click(await screen.findByRole("button", { name: "Next page" }));
  expect(await screen.findByText("DEMO Older")).toBeTruthy();
  expect(button("Next page")).toBeNull();
  fireEvent.click(button("First page")!);
  expect(await screen.findByText("DEMO Vehicle")).toBeTruthy();
});

it("pages the admin dealer list and can go back from a failed page", async () => {
  const applied = (displayName: string) => ({
    dealerId: id,
    displayName,
    legalName: null,
    city: "DEMO City",
    status: "REJECTED",
    reviewReason: null,
    verification: null,
    contactPhone: null,
    appliedAt: "2026-12-20T00:00:00.000Z",
  });
  const fetch = vi.fn(async (url: string) =>
    url.includes("?cursor=")
      ? Response.json(
          {
            error: { code: "SERVICE_UNAVAILABLE", message: "DEMO outage" },
            meta: { requestId: id },
          },
          { status: 503 },
        )
      : paged([applied("DEMO First")], other),
  );
  vi.stubGlobal("fetch", fetch);
  render(<DealerReviewQueue />);
  fireEvent.click(await screen.findByRole("button", { name: "Next page" }));
  expect(await screen.findByText("DEMO outage")).toBeTruthy();
  expect(fetch).toHaveBeenLastCalledWith(
    `/admin/dealers/api?cursor=${other}`,
    expect.anything(),
  );
  fireEvent.click(button("First page")!);
  expect(await screen.findByText("DEMO First")).toBeTruthy();
  expect(screen.queryByText("DEMO outage")).toBeNull();
});

/** Joins with a typed code, then both the change and the reload answer as set. */
async function join(change: number, reload: number) {
  let failing = false;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init?: RequestInit) => {
      const status = init?.method === "POST" ? change : reload;
      if (init?.method === "POST") failing = true;
      return failing && status !== 200
        ? Response.json(
            { error: { code: "DEMO", message: "DEMO refused" }, meta: {} },
            { status },
          )
        : reply([]);
    }),
  );
  render(<DealerConsole />);
  const code = await screen.findByLabelText<HTMLInputElement>(/Invite code/);
  fireEvent.change(code, { target: { value: "DEMO-CODE-0123456789" } });
  fireEvent.click(screen.getByRole("button", { name: "Join" }));
  await waitFor(() =>
    expect(
      screen.queryByText("Dealer workspace unavailable") ??
        screen.getByRole<HTMLButtonElement>("button", { name: "Join" })
          .disabled === false,
    ).toBeTruthy(),
  );
  // Lets a reload that follows the change answer.
  await new Promise((done) => setTimeout(done, 20));
  return code;
}

it.each([
  ["the session expired", 401, 401],
  ["the API is down", 503, 503],
  ["only the reload fails", 409, 503],
])("keeps what was typed when %s", async (_, change, reload) => {
  const code = await join(change, reload);
  expect(code.isConnected).toBe(true);
  expect(code.value).toBe("DEMO-CODE-0123456789");
  expect(screen.getByRole("alert")).toBeTruthy();
});

it("clears private content when a change finds access revoked", async () => {
  await join(403, 403);
  expect(screen.queryByLabelText(/Invite code/)).toBeNull();
  expect(screen.getByText("Dealer workspace unavailable")).toBeTruthy();
});

it("does not leave old rows up when the reload after a saved change fails", async () => {
  await join(200, 503);
  expect(screen.queryByLabelText(/Invite code/)).toBeNull();
  expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
});
