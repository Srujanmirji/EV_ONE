// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ReportListing } from "./report-form";

afterEach(() => {
  cleanup();
  sessionStorage.clear();
  vi.unstubAllGlobals();
});

const listingId = "00000000-0000-4000-8000-000000000001";
const show = () =>
  render(<ReportListing listingId={listingId} slug="demo-one" />);
const send = () =>
  fireEvent.click(screen.getByRole("button", { name: "Send report" }));
const answer = (status: number, message: string) =>
  Response.json(
    { error: { code: "CONFLICT", message }, meta: { requestId: listingId } },
    { status },
  );

it("offers sign-in with the way back before the form, and warns about the note", () => {
  const { container } = show();
  const link = screen.getByRole("link", { name: /Sign in to EVONE/ });
  expect(link.getAttribute("href")).toBe("/login?next=%2Fused-evs%2Fdemo-one");
  expect(link.compareDocumentPosition(container.querySelector("form")!)).toBe(
    Node.DOCUMENT_POSITION_FOLLOWING,
  );
  expect(screen.getByText(/phone numbers or payment details/)).toBeTruthy();
});

it("asks for a note with “Something else” and focuses it", () => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  show();
  fireEvent.change(screen.getByLabelText("What is wrong"), {
    target: { value: "OTHER" },
  });
  send();
  expect(document.activeElement).toBe(screen.getByLabelText("Details"));
  expect(screen.getByLabelText("Details").getAttribute("aria-invalid")).toBe(
    "true",
  );
  expect(fetch).not.toHaveBeenCalled();
});

it("sends once, then moves focus to the confirmation", async () => {
  const fetch = vi.fn().mockResolvedValue(Response.json({}));
  vi.stubGlobal("fetch", fetch);
  show();
  send();
  expect(screen.getByRole("button", { name: "Sending…" })).toHaveProperty(
    "disabled",
    true,
  );
  const sent = await screen.findByRole("status");
  expect(sent.textContent).toContain("Report sent");
  await waitFor(() => expect(document.activeElement).toBe(sent));
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(fetch.mock.calls[0]).toMatchObject([
    `/listing-reports/api/listings/${listingId}/reports`,
    { method: "POST", body: '{"category":"WRONG_DETAILS"}' },
  ]);
});

it.each([
  [
    "a second report",
    () => answer(409, "You already have an open report for this listing"),
    "You already have an open report for this listing",
  ],
  ["no session", () => answer(401, "x"), "Sign in to report this listing"],
  [
    "a lost connection",
    () => Promise.reject(new Error("offline")),
    "Check your connection",
  ],
])("explains %s", async (_, reply, text) => {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockImplementation(async () => reply()),
  );
  show();
  send();
  expect((await screen.findByRole("alert")).textContent).toContain(text);
});

it("keeps the report across the trip to sign-in, until it is sent", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json({})),
  );
  const details = () => screen.getByLabelText<HTMLTextAreaElement>("Details");
  const category = () =>
    screen.getByLabelText<HTMLSelectElement>("What is wrong");

  const first = show();
  expect(first.container.querySelector("details")!.open).toBe(false);
  fireEvent.change(category(), { target: { value: "OTHER" } });
  fireEvent.change(details(), { target: { value: "DEMO wrong photos" } });
  first.unmount();

  const back = show();
  expect(back.container.querySelector("details")!.open).toBe(true);
  expect(details().value).toBe("DEMO wrong photos");
  expect(category().value).toBe("OTHER");

  send();
  await screen.findByRole("status");
  expect(sessionStorage.length).toBe(0);
  expect(back.container.querySelector("details")!.open).toBe(true);
});
