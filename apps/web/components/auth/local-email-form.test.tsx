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
import { LocalEmailForm } from "./local-email-form";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("lets someone enter a code they already have when sending is limited", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) =>
      url.endsWith("/session")
        ? Response.json({ authenticated: false, delivery: "email" })
        : new Response(null, { status: 429 }),
    ),
  );
  render(<LocalEmailForm />);
  fireEvent.change(await screen.findByLabelText(/Email/), {
    target: { value: "buyer@example.com" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Send code" }));
  await waitFor(() =>
    expect(screen.getByLabelText(/Six-digit code/)).toBeTruthy(),
  );
  expect(screen.getByRole("alert").textContent).toContain("Too many");
});

it("says the code could not be delivered and sends it on retry", async () => {
  let sends = 0;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) =>
      url.endsWith("/session")
        ? Response.json({ authenticated: false, delivery: "email" })
        : ++sends === 1
          ? new Response(null, { status: 503 })
          : Response.json({ ok: true }),
    ),
  );
  render(<LocalEmailForm />);
  fireEvent.change(await screen.findByLabelText(/Email/), {
    target: { value: "buyer@example.com" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Send code" }));
  expect((await screen.findByRole("alert")).textContent).toContain(
    "couldn’t be delivered",
  );
  fireEvent.click(screen.getByRole("button", { name: "Send code" }));
  expect(await screen.findByLabelText(/Six-digit code/)).toBeTruthy();
});

it("offers the way back to the listing once signed in", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () =>
      Response.json({ authenticated: true, delivery: "email" }),
    ),
  );
  render(<LocalEmailForm destination="/used-evs/demo-listing" />);
  expect(
    (
      await screen.findByRole("link", { name: "Continue to the listing" })
    ).getAttribute("href"),
  ).toBe("/used-evs/demo-listing");
});

it("drops unsent enquiry and report drafts on sign-out, not on arriving signed in", async () => {
  sessionStorage.setItem("evone:enquiry:demo-1", "DEMO draft");
  sessionStorage.setItem("evone:enquiry:demo-2", "DEMO draft");
  sessionStorage.setItem("evone:report:listing:demo-1", "DEMO report");
  sessionStorage.setItem("other", "kept");
  vi.stubGlobal(
    "fetch",
    vi.fn(async () =>
      Response.json({ authenticated: true, delivery: "email" }),
    ),
  );
  render(<LocalEmailForm />);
  const signOut = await screen.findByRole("button", { name: /sign out/i });
  expect(sessionStorage.getItem("evone:enquiry:demo-1")).toBe("DEMO draft");
  fireEvent.click(signOut);
  await waitFor(() =>
    expect(sessionStorage.getItem("evone:enquiry:demo-1")).toBeNull(),
  );
  expect(sessionStorage.getItem("evone:enquiry:demo-2")).toBeNull();
  expect(sessionStorage.getItem("evone:report:listing:demo-1")).toBeNull();
  expect(sessionStorage.getItem("other")).toBe("kept");
});

it("keeps the person in the form when a send or a code fails", async () => {
  let sends = 0;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      if (url.endsWith("/session"))
        return Response.json({ authenticated: false, delivery: "email" });
      if (url.endsWith("/verify")) return new Response(null, { status: 400 });
      return ++sends === 1
        ? new Response(null, { status: 503 })
        : Response.json({ ok: true });
    }),
  );
  render(<LocalEmailForm />);
  const email = await screen.findByLabelText(/Email/);
  fireEvent.change(email, { target: { value: "buyer@example.com" } });
  const press = (name: string) => {
    const button = screen.getByRole("button", { name });
    button.focus();
    fireEvent.click(button);
  };

  press("Send code");
  await screen.findByRole("alert");
  await waitFor(() => expect(document.activeElement).toBe(email));

  press("Send code");
  const code = await screen.findByLabelText(/Six-digit code/);
  await waitFor(() => expect(document.activeElement).toBe(code));
  // Read out with the field, because a status added as focus moves is not.
  expect(
    document.getElementById(code.getAttribute("aria-describedby")!)
      ?.textContent,
  ).toBe("Check your email for the sign-in code.");

  fireEvent.change(code, { target: { value: "000000" } });
  press("Sign in");
  await screen.findByRole("alert");
  await waitFor(() => expect(document.activeElement).toBe(code));
});

it("has focus back on the email as soon as a failed send is shown", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) =>
      url.endsWith("/session")
        ? Response.json({ authenticated: false, delivery: "email" })
        : new Response(null, { status: 503 }),
    ),
  );
  render(<LocalEmailForm />);
  const email = await screen.findByLabelText(/Email/);
  fireEvent.change(email, { target: { value: "buyer@example.com" } });
  const send = screen.getByRole("button", { name: "Send code" });
  send.focus();
  const seen = focusWhen(() => screen.queryByRole("alert"));
  fireEvent.click(send);
  expect(await seen).toBe(email);
});
