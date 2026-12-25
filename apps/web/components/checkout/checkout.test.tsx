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
import { checkoutEnabled } from "@/lib/checkout/config";
import { OrderWorkspace, toPaise } from "@/components/order-admin/workspace";
import { Checkout } from "./checkout";
import { Orders } from "./orders";

const id = "27b7105e-4772-4827-b8a8-04b481e98d10";
const address = {
  name: "Demo Buyer",
  phone: "9000000000",
  line1: "1 Demo Street",
  city: "Demo City",
  state: "Karnataka",
  pincode: "560001",
};
const order = (change: object = {}) => ({
  id,
  status: "QUOTED",
  createdAt: "2026-12-25T00:00:00.000Z",
  expiresAt: "2026-12-25T00:15:00.000Z",
  paidAt: null,
  cancelledAt: null,
  currency: "INR",
  subtotalPaise: "100000",
  shippingPaise: "9900",
  taxIncludedPaise: "15254",
  totalPaise: "109900",
  refundedPaise: "0",
  draftRules: true,
  rulesVersion: "draft-test",
  returnsNote: "DRAFT note.",
  address,
  lines: [
    {
      productId: id,
      name: "DEMO cable",
      quantity: 1,
      unitPricePaise: "100000",
      lineTotalPaise: "100000",
    },
  ],
  ...change,
});
const reply = (data: unknown) =>
  Response.json({ data, meta: { requestId: id } });
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** As a staff list sends it: paid, with no delivery address. */
const adminOrder = () =>
  JSON.parse(
    JSON.stringify(order({ status: "PAID", address: undefined })),
  ) as object;

it("stays off unless switched on", () => {
  expect(checkoutEnabled({})).toBe(false);
  expect(checkoutEnabled({ CHECKOUT_ENABLED: "TRUE" })).toBe(false);
});

it("shows field errors without sending a bad address", () => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  render(<Checkout />);
  fireEvent.click(screen.getByRole("button", { name: "Show total" }));
  expect(screen.getByText("Enter a 6-digit PIN code")).toBeTruthy();
  expect(fetch).not.toHaveBeenCalled();
});

it("shows the total and draft warning before the order is placed", async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(reply({ ...order(), payment: null }));
  vi.stubGlobal("fetch", fetch);
  render(<Checkout />);
  const labels = {
    name: "Full name",
    phone: "Mobile number",
    line1: "Address",
    city: "City",
    state: "State",
    pincode: "PIN code",
  } as const;
  for (const [key, label] of Object.entries(labels))
    fireEvent.change(
      screen.getByLabelText(new RegExp(`^${label}( \\(required\\))?$`)),
      { target: { value: address[key as keyof typeof address] } },
    );
  fireEvent.click(screen.getByRole("button", { name: "Show total" }));
  expect(
    await screen.findByRole("button", { name: "Place order and hold stock" }),
  ).toBeTruthy();
  expect(screen.getByText("₹1,099")).toBeTruthy();
  expect(screen.getByText(/not approved/)).toBeTruthy();
  expect(JSON.parse(fetch.mock.calls[0]![1].body)).toEqual({ address });
});

it("shows empty and failed order history", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValueOnce(reply({ items: [], nextCursor: null })),
  );
  render(<Orders />);
  expect(await screen.findByText("No orders yet")).toBeTruthy();
  cleanup();
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("down")));
  render(<Orders />);
  expect(await screen.findByText("Your orders did not load")).toBeTruthy();
});

it("dates an order in Indian time and shows the whole address", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(
      reply({
        items: [
          order({
            status: "PAID",
            createdAt: "2026-12-25T20:00:00.000Z",
            payment: null,
          }),
        ],
        nextCursor: null,
      }),
    ),
  );
  render(<Orders />);
  expect(await screen.findByText(/26 Dec 2026/)).toBeTruthy();
  expect(screen.getByText(/Demo City, Karnataka 560001/)).toBeTruthy();
});

it("turns rupees into paise exactly", () => {
  expect(toPaise("1099.5")).toBe("109950");
  expect(toPaise("0.07")).toBe("7");
  for (const bad of ["0", "-1", "1.234", "1e3", ""])
    expect(toPaise(bad)).toBeNull();
});

it("does not offer a requester their own approval", async () => {
  const request = vi.fn().mockResolvedValue({
    data: {
      items: [
        {
          ...adminOrder(),
          accountId: id,
          reviewReason: null,
          providerOrderId: "order_demo",
          providerPaymentId: "pay_demo",
          refunds: [
            {
              id,
              status: "REQUESTED",
              amountPaise: "100",
              reason: "DEMO",
              cancelOrder: false,
              requestedByMe: true,
              createdAt: "2026-12-25T00:00:00.000Z",
            },
          ],
        },
      ],
      nextCursor: null,
    },
    meta: { requestId: id },
  });
  render(<OrderWorkspace request={request} />);
  expect(
    await screen.findByText("Another admin must decide this."),
  ).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Approve and send" })).toBeNull();
  await waitFor(() =>
    expect(request).toHaveBeenCalledWith("orders?view=attention"),
  );
});

it("fetches a delivery address only when staff ask for it", async () => {
  const listed = {
    ...adminOrder(),
    accountId: id,
    reviewReason: null,
    providerOrderId: "order_demo",
    providerPaymentId: "pay_demo",
    refunds: [],
  };
  const request = vi.fn(async (path: string) => ({
    data: path.startsWith("orders?")
      ? { items: [listed], nextCursor: null }
      : { ...listed, address },
    meta: { requestId: id },
  }));
  render(<OrderWorkspace request={request} />);
  const show = await screen.findByRole("button", {
    name: "Show delivery address",
  });
  expect(screen.queryByText(/1 Demo Street/)).toBeNull();
  fireEvent.click(show);
  expect(await screen.findByText(/1 Demo Street/)).toBeTruthy();
  expect(screen.getByText(/9000000000/)).toBeTruthy();
  expect(request).toHaveBeenCalledWith(`orders/${id}`);
});
