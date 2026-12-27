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
import { SaveButton, SavedSession } from "./saved";

vi.mock("next/navigation", () => ({
  usePathname: () => "/used-evs/demo-listing",
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const favourite = (n: number) => ({
  listingId: `27b7105e-4772-4827-b8a8-04b481e98d1${n}`,
  slug: `demo-listing-${n}`,
  vehicle: `DEMO Vehicle ${n}`,
  year: 2024,
  askingPricePaise: "100000000",
  city: "DEMO City",
});
const list = (...items: unknown[]) =>
  Response.json({ data: items, meta: { requestId: favourite(0).listingId } });

/** `saved` answers the list GETs in turn; `removal` answers each DELETE. */
function stub(
  saved: Array<() => Response>,
  removal: () => Response | Promise<Response> = () => Response.json({}),
) {
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    if (url === "/auth/email/session")
      return Response.json({ authenticated: true });
    if (init?.method === "DELETE") return removal();
    return (saved.length > 1 ? saved.shift()! : saved[0]!)();
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}
const deletes = (fetchMock: ReturnType<typeof stub>) =>
  fetchMock.mock.calls.filter(([, init]) => init?.method === "DELETE");
const removeButtons = () => screen.findAllByRole("button", { name: "Remove" });

it("keeps the list and alerts when a removal fails", async () => {
  stub([() => list(favourite(1), favourite(2))], () =>
    Response.json({}, { status: 500 }),
  );
  render(<SavedSession />);
  fireEvent.click((await removeButtons())[0]!);
  expect((await screen.findByRole("alert")).textContent).toContain(
    "DEMO Vehicle 1",
  );
  expect(screen.getByText("2024 DEMO Vehicle 1")).toBeTruthy();
  expect(screen.getByText("2024 DEMO Vehicle 2")).toBeTruthy();
  expect(await removeButtons()).toHaveLength(2);
});

it("moves focus to the list and announces a removal", async () => {
  stub([() => list(favourite(1), favourite(2))]);
  render(<SavedSession />);
  fireEvent.click((await removeButtons())[0]!);
  const region = screen.getByRole("region", { name: "Saved listings" });
  await waitFor(() => expect(document.activeElement).toBe(region));
  expect(screen.queryByText("2024 DEMO Vehicle 1")).toBeNull();
  expect(screen.getByText("2024 DEMO Vehicle 2")).toBeTruthy();
  expect(region.textContent).toContain("Removed 2024 DEMO Vehicle 1");
});

it("shows the empty state after the last removal, with focus kept", async () => {
  stub([() => list(favourite(1))]);
  render(<SavedSession />);
  fireEvent.click((await removeButtons())[0]!);
  await screen.findByText("No saved listings");
  expect(document.activeElement).toBe(
    screen.getByRole("region", { name: "Saved listings" }),
  );
});

it("sends one request for a double click", async () => {
  let finish: (response: Response) => void = () => undefined;
  const fetchMock = stub(
    [() => list(favourite(1))],
    () => new Promise<Response>((resolve) => (finish = resolve)),
  );
  render(<SavedSession />);
  const [button] = await removeButtons();
  fireEvent.click(button!);
  fireEvent.click(button!);
  expect(deletes(fetchMock)).toHaveLength(1);
  finish(Response.json({}));
  await screen.findByText("No saved listings");
});

it("shows the empty state", async () => {
  stub([() => list()]);
  render(<SavedSession />);
  expect(await screen.findByText("No saved listings")).toBeTruthy();
});

it("shows a load error and recovers on retry", async () => {
  stub([() => Response.json({}, { status: 500 }), () => list(favourite(1))]);
  render(<SavedSession />);
  await screen.findByText("Saved listings are unavailable");
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(await screen.findByText("2024 DEMO Vehicle 1")).toBeTruthy();
});

it("sends a signed-out visitor to sign in and back to this listing", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json({}, { status: 401 })),
  );
  render(<SaveButton listingId={favourite(1).listingId} />);
  fireEvent.click(screen.getByRole("button", { name: "Save listing" }));
  const link = await screen.findByRole("link", {
    name: "Sign in to save listings",
  });
  expect(link.getAttribute("href")).toBe(
    "/login?next=%2Fused-evs%2Fdemo-listing",
  );
});
