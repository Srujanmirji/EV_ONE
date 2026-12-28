// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import ErrorPage from "../app/error";
import GlobalError from "../app/global-error";

afterEach(cleanup);

describe.each([
  ["error", ErrorPage],
  ["global-error", GlobalError],
])("%s page", (_name, Page) => {
  it("offers retry and a way home without showing the error", () => {
    const retry = vi.fn();
    const failure = Object.assign(new Error("SENTINEL internal detail"), {
      digest: "1234",
    });
    // The boundary passes `error`; the page deliberately does not read it.
    const Boundary = Page as React.FC<{ error: Error; retry: () => void }>;
    render(<Boundary error={failure} retry={retry} />);

    expect(
      screen.getByRole("heading", { level: 1, name: "Something went wrong" }),
    ).toBeTruthy();
    expect(
      screen.getByRole("link", { name: "Go to the home page" }),
    ).toHaveProperty("pathname", "/");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(retry).toHaveBeenCalledOnce();
    expect(document.documentElement.textContent).not.toContain("SENTINEL");
  });
});
