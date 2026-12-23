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
