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
import { EnquiryForm } from "./form";

const id = "27b7105e-4772-4827-b8a8-04b481e98d10";
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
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
  expect(document.activeElement).toBe(
    screen.getByRole("button", { name: "Send enquiry" }),
  );

  respond(200, {});
  submit();
  await screen.findByText("Enquiry sent");
  expect(document.activeElement?.textContent).toContain("Enquiry sent");
});
