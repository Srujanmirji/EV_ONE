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
import { EnquiryForm } from "./form";

vi.mock("next/navigation", () => ({
  usePathname: () => "/used-evs/demo-listing",
}));

const id = "27b7105e-4772-4827-b8a8-04b481e98d10";
afterEach(() => {
  cleanup();
  sessionStorage.clear();
  vi.unstubAllGlobals();
});
const message = () => screen.getByLabelText<HTMLTextAreaElement>(/Message/);
const consent = () =>
  screen.getByLabelText<HTMLInputElement>(/Share my message/);
function respond(status: number, body: unknown) {
  const fetchMock = vi.fn().mockResolvedValue(Response.json(body, { status }));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}
function fill() {
  fireEvent.change(screen.getByLabelText(/Message/), {
    target: { value: "DEMO: is this still available?" },
  });
  fireEvent.click(screen.getByLabelText(/Share my message/));
}
const submit = () =>
  fireEvent.click(screen.getByRole("button", { name: "Send enquiry" }));

it("starts without consent and sends nothing until the form is valid", () => {
  const fetchMock = respond(200, {});
  render(<EnquiryForm listingId={id} />);
  expect(
    screen.getByLabelText<HTMLInputElement>(/Share my message/).checked,
  ).toBe(false);
  submit();
  expect(fetchMock).not.toHaveBeenCalled();
  expect(screen.getByText(/at least 10 characters/)).toBeTruthy();
  expect(screen.queryByLabelText(/Mobile number/)).toBeNull();
  expect(screen.getByText(/Tick the box/)).toBeTruthy();
});

it("sends the enquiry and confirms it", async () => {
  const fetchMock = respond(200, {});
  render(<EnquiryForm listingId={id} />);
  fill();
  submit();
  await waitFor(() => expect(screen.getByText("Enquiry sent")).toBeTruthy());
  expect(fetchMock).toHaveBeenCalledWith(
    `/enquiries/api/${id}`,
    expect.objectContaining({
      body: JSON.stringify({
        message: "DEMO: is this still available?",
        consent: true,
      }),
    }),
  );
});

it("offers sign-in when the session is missing", async () => {
  respond(401, {});
  render(<EnquiryForm listingId={id} />);
  fill();
  submit();
  await waitFor(() =>
    expect(screen.getByRole("link", { name: /Sign in/ })).toBeTruthy(),
  );
});

it("shows the API's reason and keeps what the buyer typed", async () => {
  respond(429, {
    error: { code: "RATE_LIMITED", message: "You have reached today's limit." },
    meta: { requestId: id },
  });
  render(<EnquiryForm listingId={id} />);
  fill();
  submit();
  await waitFor(() =>
    expect(screen.getByRole("alert").textContent).toContain("today's limit"),
  );
  expect(screen.getByLabelText<HTMLTextAreaElement>(/Message/).value).toBe(
    "DEMO: is this still available?",
  );
});

it("sends a signed-out buyer to sign in and back to this listing", async () => {
  respond(401, {});
  render(<EnquiryForm listingId={id} />);
  fill();
  submit();
  const link = await screen.findByRole("link", { name: /Sign in/ });
  expect(link.getAttribute("href")).toBe(
    "/login?next=%2Fused-evs%2Fdemo-listing",
  );
});

it("keeps only the message, per listing, and restores it without consent", async () => {
  respond(401, {});
  const first = render(<EnquiryForm listingId={id} />);
  fill();
  submit();
  await screen.findByRole("link", { name: /Sign in/ });
  expect(Object.entries({ ...sessionStorage })).toEqual([
    [`evone:enquiry:${id}`, "DEMO: is this still available?"],
  ]);
  first.unmount();

  const other = render(<EnquiryForm listingId="another-listing" />);
  expect(message().value).toBe("");
  other.unmount();

  const fetchMock = respond(200, {});
  render(<EnquiryForm listingId={id} />);
  expect(message().value).toBe("DEMO: is this still available?");
  expect(consent().checked).toBe(false);
  fireEvent.click(consent());
  submit();
  await screen.findByText("Enquiry sent");
  expect(fetchMock).toHaveBeenCalledWith(
    `/enquiries/api/${id}`,
    expect.objectContaining({
      body: JSON.stringify({
        message: "DEMO: is this still available?",
        consent: true,
      }),
    }),
  );
});

it("forgets the message once it is sent", async () => {
  respond(200, {});
  render(<EnquiryForm listingId={id} />);
  fill();
  submit();
  await screen.findByText("Enquiry sent");
  expect(sessionStorage.length).toBe(0);
});

it("still works when storage is blocked", () => {
  const blocked = () => {
    throw new DOMException("blocked", "SecurityError");
  };
  vi.stubGlobal("sessionStorage", {
    getItem: blocked,
    setItem: blocked,
    removeItem: blocked,
    clear: () => undefined,
  });
  render(<EnquiryForm listingId={id} />);
  fill();
  expect(message().value).toBe("DEMO: is this still available?");
});

it("moves focus to what needs attention, then to the confirmation", async () => {
  respond(429, {
    error: { code: "RATE_LIMITED", message: "You have sent too many." },
    meta: { requestId: "r" },
  });
  render(<EnquiryForm listingId={id} />);
  submit();
  expect(document.activeElement).toBe(screen.getByLabelText(/^Message/));

  fill();
  submit();
  await screen.findByRole("alert");
  await waitFor(() =>
    expect(document.activeElement).toBe(
      screen.getByRole("button", { name: "Send enquiry" }),
    ),
  );

  respond(200, {});
  submit();
  await screen.findByText("Enquiry sent");
  await waitFor(() =>
    expect(document.activeElement?.textContent).toContain("Enquiry sent"),
  );
});

it("has focus on the confirmation as soon as it is shown", async () => {
  respond(200, {});
  render(<EnquiryForm listingId={id} />);
  fill();
  const seen = focusWhen(() => screen.queryByText("Enquiry sent"));
  submit();
  const focused = await seen;
  expect(focused).toBe(
    screen.getByText("Enquiry sent").closest('[tabindex="-1"]'),
  );
});
