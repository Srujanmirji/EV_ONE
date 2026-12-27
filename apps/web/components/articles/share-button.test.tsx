// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ShareButton } from "./share-button";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const press = (stub: object) => {
  vi.stubGlobal("navigator", stub);
  render(<ShareButton title="DEMO title" />);
  fireEvent.click(screen.getByRole("button", { name: "Share" }));
};
const url = `${window.location.origin}${window.location.pathname}`;

it("uses the share sheet, and a cancel copies nothing", async () => {
  const writeText = vi.fn();
  const share = vi
    .fn()
    .mockRejectedValue(new DOMException("cancelled", "AbortError"));
  press({ share, clipboard: { writeText } });
  await vi.waitFor(() =>
    expect(share).toHaveBeenCalledWith({ title: "DEMO title", url }),
  );
  expect(writeText).not.toHaveBeenCalled();
  expect(screen.getByRole("status").textContent).toBe("");
});

it("copies the link without a share sheet", async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  press({ clipboard: { writeText } });
  await screen.findByText("Link copied.");
  expect(writeText).toHaveBeenCalledWith(url);
});

it("says so when the link cannot be copied", async () => {
  press({
    clipboard: { writeText: vi.fn().mockRejectedValue(new Error("denied")) },
  });
  await screen.findByText(/Could not copy/);
});
