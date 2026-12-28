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
import { AddToCart, Cart } from "./cart";

const id = "27b7105e-4772-4827-b8a8-04b481e98d10";
const cart = (items: unknown[], subtotalPaise = "0") =>
  Response.json({
    data: { items, subtotalPaise },
    meta: { requestId: id },
  });
const line = (status = "AVAILABLE", quantity = 2) => ({
  status,
  productId: id,
  quantity,
  slug: "demo-cable",
  name: "DEMO cable",
  isDemo: true,
  unitPricePaise: "100000",
  lineTotalPaise: String(100000 * quantity),
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
function stub(...responses: Response[]) {
  const mock = vi.fn();
  for (const response of responses) mock.mockResolvedValueOnce(response);
  vi.stubGlobal("fetch", mock);
  return mock;
}
const add = () =>
  fireEvent.click(screen.getByRole("button", { name: "Add to cart" }));

it("adds one when the accessory is not in the cart yet", async () => {
  const mock = stub(cart([line("AVAILABLE", 1)]));
  render(<AddToCart productId={id} />);
  add();
  expect(await screen.findByRole("link", { name: "View cart" })).toBeTruthy();
  expect(mock).toHaveBeenCalledTimes(1);
  expect(mock).toHaveBeenCalledWith(
    `/cart/api/items/${id}`,
    expect.objectContaining({
      method: "PUT",
      body: JSON.stringify({ quantity: 1, ifAbsent: true }),
    }),
  );
});

it("offers sign-in when there is no session", async () => {
  stub(
    Response.json(
      {
        error: { code: "UNAUTHENTICATED", message: "Sign in" },
        meta: { requestId: id },
      },
      { status: 401 },
    ),
  );
  render(<AddToCart productId={id} />);
  add();
  expect(
    await screen.findByRole("link", { name: "Sign in to use the cart" }),
  ).toBeTruthy();
});

it("shows the server's subtotal, not one of its own", async () => {
  stub(cart([line()], "123400"));
  render(<Cart />);
  expect(await screen.findByText("₹1,234")).toBeTruthy();
});

it("shows the empty state", async () => {
  stub(cart([]));
  render(<Cart />);
  expect(await screen.findByText("Your cart is empty")).toBeTruthy();
});

it("says so when stock ran short", async () => {
  stub(cart([line("NOT_ENOUGH_STOCK")]));
  render(<Cart />);
  expect(await screen.findByText(/Not enough in stock/)).toBeTruthy();
});

it("shows a withdrawn accessory without its details, and removes it", async () => {
  stub(cart([{ status: "UNAVAILABLE", productId: id, quantity: 1 }]), cart([]));
  render(<Cart />);
  expect(
    await screen.findByText("This accessory is no longer available."),
  ).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Remove" }));
  expect(await screen.findByText("Your cart is empty")).toBeTruthy();
});

it("offers sign-in when the session expires on the cart page", async () => {
  stub(
    cart([line()], "200000"),
    Response.json(
      {
        error: { code: "UNAUTHENTICATED", message: "Sign in" },
        meta: { requestId: id },
      },
      { status: 401 },
    ),
  );
  render(<Cart />);
  fireEvent.click(await screen.findByRole("button", { name: "Remove" }));
  expect(
    await screen.findByRole("link", { name: "Sign in to use the cart" }),
  ).toBeTruthy();
});

it("reloads the server's cart when a change is refused", async () => {
  stub(
    cart([line()], "200000"),
    Response.json(
      {
        error: { code: "CONFLICT", message: "That quantity is not available" },
        meta: { requestId: id },
      },
      { status: 409 },
    ),
    cart([line("NOT_ENOUGH_STOCK")]),
  );
  render(<Cart />);
  fireEvent.change(await screen.findByLabelText(/Quantity of DEMO cable/), {
    target: { value: "9" },
  });
  await waitFor(() =>
    expect(screen.getByText("That quantity is not available")).toBeTruthy(),
  );
  expect(await screen.findByText(/Not enough in stock/)).toBeTruthy();
  expect(screen.getByText("₹0")).toBeTruthy();
});

it("holds back checkout and names the lines to fix", async () => {
  stub(
    cart([
      line("NOT_ENOUGH_STOCK"),
      { status: "UNAVAILABLE", productId: `${id.slice(0, -1)}1`, quantity: 1 },
    ]),
  );
  render(<Cart checkout />);
  const notice = await screen.findByText(/Before you can check out/);
  expect(notice.textContent).toContain("DEMO cable");
  expect(notice.textContent).toContain("no longer available");
  expect(screen.queryByRole("link", { name: "Check out" })).toBeNull();
});

it("links to checkout when every line is available", async () => {
  stub(cart([line()], "200000"));
  render(<Cart checkout />);
  expect(await screen.findByRole("link", { name: "Check out" })).toBeTruthy();
  expect(screen.queryByText(/Before you can check out/)).toBeNull();
});
