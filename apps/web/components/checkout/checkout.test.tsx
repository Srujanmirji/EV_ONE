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
import { focusWhen } from "@/lib/testing/focus-when";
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
            address: { ...address, line2: "DEMO landmark" },
            payment: null,
          }),
        ],
        nextCursor: null,
      }),
    ),
  );
  render(<Orders />);
  expect(await screen.findByText(/26 Dec 2026/)).toBeTruthy();
  expect(
    screen.getByText(
      /1 Demo Street, DEMO landmark, Demo City, Karnataka 560001/,
    ),
  ).toBeTruthy();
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
              paymentId: null,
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

const labels = {
  name: "Full name",
  phone: "Mobile number",
  line1: "Address",
  city: "City",
  state: "State",
  pincode: "PIN code",
} as const;
const field = (label: string) =>
  screen.getByLabelText<HTMLInputElement>(
    new RegExp(`^${label.replace(/[()]/g, "\\$&")}( \\(required\\))?$`),
  );
const fill = (values: Partial<typeof address>) => {
  for (const [key, value] of Object.entries(values))
    fireEvent.change(field(labels[key as keyof typeof labels]), {
      target: { value },
    });
};
const showTotal = () =>
  fireEvent.click(screen.getByRole("button", { name: "Show total" }));

it("moves focus to the first invalid field", () => {
  render(<Checkout />);
  fill({ name: address.name });
  showTotal();
  expect(document.activeElement).toBe(field("Mobile number"));
});

it("focuses the total and keeps the address after an expired one", async () => {
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValueOnce(reply({ ...order(), payment: null }))
      .mockResolvedValueOnce(
        Response.json(
          {
            error: {
              code: "CONFLICT",
              message: "This total has expired. Get a new one.",
            },
            meta: { requestId: id },
          },
          { status: 409 },
        ),
      ),
  );
  render(<Checkout />);
  fill(address);
  fireEvent.change(field("Area or landmark (optional)"), {
    target: { value: "DEMO landmark" },
  });
  showTotal();
  const heading = await screen.findByRole("heading", { name: "Your total" });
  await waitFor(() => expect(document.activeElement).toBe(heading));
  fireEvent.click(
    screen.getByRole("button", { name: "Place order and hold stock" }),
  );
  await screen.findByText("This total has expired. Get a new one.");
  fireEvent.click(screen.getByRole("button", { name: "Change address" }));
  expect(field("Full name").value).toBe(address.name);
  expect(field("Area or landmark (optional)").value).toBe("DEMO landmark");
  expect(field("PIN code").value).toBe(address.pincode);
});

it("asks for one older page however fast it is clicked", async () => {
  const older = order({
    id: `${id.slice(0, -1)}1`,
    status: "PAID",
    payment: null,
  });
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(
      reply({
        items: [order({ status: "PAID", payment: null })],
        nextCursor: id,
      }),
    )
    .mockImplementation(async () =>
      reply({ items: [older], nextCursor: null }),
    );
  vi.stubGlobal("fetch", fetch);
  render(<Orders />);
  const button = await screen.findByRole("button", { name: "Older orders" });
  fireEvent.click(button);
  fireEvent.click(button);
  await waitFor(() =>
    expect(screen.queryByRole("button", { name: "Older orders" })).toBeNull(),
  );
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(screen.getAllByRole("listitem")).toHaveLength(4);
});

it("says a late payment is under review, not that nothing was paid", async () => {
  const items = (["PENDING_PAYMENT", "EXPIRED"] as const).map((status, n) =>
    order({
      id: id.replace(/.$/, String(n)),
      status,
      paymentUnderReview: true,
      payment: null,
    }),
  );
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(reply({ items, nextCursor: null })),
  );
  render(<Orders />);
  expect(
    await screen.findAllByRole("heading", { name: "Payment under review" }),
  ).toHaveLength(2);
  expect(screen.getAllByText(/Please do not pay again/)).toHaveLength(2);
  expect(screen.queryByText(/Awaiting payment|without payment/i)).toBeNull();
  // Only the unpaid order can still be cancelled.
  expect(screen.getAllByRole("button", { name: "Cancel order" })).toHaveLength(
    1,
  );
});

it("does not say an expired order had no payment", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(
      reply({
        items: [
          order({
            status: "EXPIRED",
            refundedPaise: "109900",
            payment: null,
          }),
        ],
        nextCursor: null,
      }),
    ),
  );
  render(<Orders />);
  expect(await screen.findByRole("heading", { name: "Expired" })).toBeTruthy();
});

it("lets staff cancel a paid order only once it is all refunded", async () => {
  const listed = (refundedPaise: string, n: number) => ({
    ...adminOrder(),
    id: id.replace(/.$/, String(n)),
    refundedPaise,
    accountId: id,
    reviewReason: null,
    providerOrderId: "order_demo",
    providerPaymentId: "pay_demo",
    refunds: [],
  });
  const request = vi.fn((path: string) =>
    Promise.resolve(
      path.startsWith("orders?")
        ? {
            data: {
              items: [listed("109900", 1), listed("100", 2)],
              nextCursor: null,
            },
            meta: { requestId: id },
          }
        : {},
    ),
  );
  render(<OrderWorkspace request={request} />);
  const button = await screen.findByRole("button", {
    name: "Cancel refunded order",
  });
  fireEvent.click(button);
  expect(
    await screen.findByText("Order cancelled and its stock returned."),
  ).toBeTruthy();
  expect(request).toHaveBeenCalledWith(
    `orders/${id.replace(/.$/, "1")}/cancel`,
    {},
    undefined,
  );
});

it("has focus on the total as soon as it is shown", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(reply({ ...order(), payment: null })),
  );
  render(<Checkout />);
  fill(address);
  const heading = () => screen.queryByRole("heading", { name: "Your total" });
  const seen = focusWhen(heading);
  showTotal();
  expect(await seen).toBe(heading());
});
