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
import { RequestError } from "@/components/leads/request";
import { OrderAdminSession } from "./session";
import { OrderWorkspace, type OrderAdminRequestFn } from "./workspace";

vi.mock("@/components/auth/workspace-session", () => ({
  LocalWorkspaceSession: ({ children }: { children: React.ReactNode }) =>
    children,
}));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const id = "27b7105e-4772-4827-b8a8-04b481e98d10";
const other = "27b7105e-4772-4827-b8a8-04b481e98d11";
const flagId = "27b7105e-4772-4827-b8a8-04b481e98d12";
const when = "2026-12-25T00:00:00.000Z";
const payment = (change: object = {}) => ({
  id,
  kind: "ORDER",
  providerPaymentId: "pay_demo_own",
  amountPaise: "109900",
  currency: "INR",
  refundedPaise: "0",
  recordedAt: when,
  ...change,
});
const extra = payment({
  id: other,
  kind: "EXTRA",
  providerPaymentId: "pay_demo_extra",
});
const order = (change: object = {}) => ({
  id,
  status: "PAID",
  createdAt: when,
  expiresAt: when,
  paidAt: when,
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
  lines: [],
  accountId: id,
  reviewReason: "EXTRA_PAYMENT",
  providerOrderId: "order_demo",
  providerPaymentId: "pay_demo_own",
  refunds: [],
  payments: [payment(), extra],
  reviewFlags: [
    {
      id: flagId,
      reason: "EXTRA_PAYMENT",
      paymentId: other,
      createdAt: when,
      resolvedAt: null,
      resolutionNote: null,
    },
  ],
  ...change,
});
const page = (items: object[], nextCursor: string | null = null) => ({
  data: { items, nextCursor },
  meta: { requestId: id },
});
/** Lists `items`; every other call answers from `post`. */
function server(items: object[], post = async (): Promise<unknown> => ({})) {
  return vi.fn<OrderAdminRequestFn>(async (path) =>
    path.startsWith("orders?") ? page(items) : post(),
  );
}
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const press = (name: string) =>
  fireEvent.click(screen.getByRole("button", { name }));
const posts = (request: ReturnType<typeof server>) =>
  request.mock.calls.filter(([path]) => !path.startsWith("orders?"));
/** Waits for the page to be idle again after a write. */
const idle = () =>
  waitFor(() =>
    expect(
      screen.getByRole<HTMLButtonElement>("button", { name: "Request refund" })
        .disabled,
    ).toBe(false),
  );

it("lists payments and refunds the one chosen", async () => {
  const request = server([order()]);
  render(<OrderWorkspace request={request} />);
  expect(
    await screen.findByText(/Extra payment/, { selector: "li" }),
  ).toBeTruthy();
  expect(screen.getByText(/Order payment/, { selector: "li" })).toBeTruthy();
  expect(
    screen.getByLabelText("Cancel the order too (refund all that is left)"),
  ).toBeTruthy();
  type("Payment to refund", other);
  // An extra payment cannot cancel the order.
  expect(
    screen.queryByLabelText("Cancel the order too (refund all that is left)"),
  ).toBeNull();
  type("Refund amount in rupees", "1099");
  type("Reason for refund", "DEMO paid twice");
  press("Request refund");
  await waitFor(() => expect(posts(request)).toHaveLength(1));
  expect(posts(request)[0]).toEqual([
    `orders/${id}/refunds`,
    {
      amountPaise: "109900",
      reason: "DEMO paid twice",
      cancelOrder: false,
      paymentId: other,
    },
    expect.stringMatching(/^[0-9a-f-]{36}$/),
  ]);
});

it("keeps the key until the refund is accepted", async () => {
  const post = vi
    .fn<() => Promise<unknown>>()
    .mockRejectedValueOnce(new Error("connection lost"))
    .mockResolvedValueOnce({})
    .mockRejectedValueOnce(new Error("connection lost"))
    .mockRejectedValueOnce(new RequestError(429, "Too many requests."))
    .mockResolvedValue({});
  const request = server([order()], post);
  render(<OrderWorkspace request={request} />);
  await screen.findByRole("button", { name: "Request refund" });
  type("Refund amount in rupees", "5");
  type("Reason for refund", "DEMO reason");
  for (let attempt = 1; attempt <= 5; attempt++) {
    press("Request refund");
    await waitFor(() => expect(posts(request)).toHaveLength(attempt));
    await idle();
  }
  const keys = posts(request).map(([, , key]) => key);
  expect(keys[1]).toBe(keys[0]);
  // Accepted, so the next one is a new refund.
  expect(keys[2]).not.toBe(keys[1]);
  // A refused retry says nothing about the first try: still the same refund.
  expect(keys.slice(3)).toEqual([keys[2], keys[2]]);
  // The own payment is the default and is not named.
  expect(posts(request)[0]![1]).not.toHaveProperty("paymentId");
});

it("says a refund was asked for and empties the form", async () => {
  let refunds: object[] = [];
  const request = vi.fn<OrderAdminRequestFn>(async (path) => {
    if (path.startsWith("orders?")) return page([order({ refunds })]);
    refunds = [
      {
        id: flagId,
        status: "REQUESTED",
        amountPaise: "500",
        reason: "DEMO reason",
        cancelOrder: false,
        requestedByMe: true,
        createdAt: when,
        paymentId: id,
      },
    ];
    return {};
  });
  render(<OrderWorkspace request={request} />);
  await screen.findByRole("button", { name: "Request refund" });
  type("Refund amount in rupees", "5");
  type("Reason for refund", "DEMO reason");
  press("Request refund");
  expect(
    await screen.findByText("Refund requested. Another admin must approve it."),
  ).toBeTruthy();
  await waitFor(() =>
    expect(
      screen.getByLabelText<HTMLInputElement>("Refund amount in rupees").value,
    ).toBe(""),
  );
});

it("offers a mismatched payment in its own currency", async () => {
  const request = server([
    order({
      status: "PENDING_PAYMENT",
      providerPaymentId: null,
      payments: [
        payment({ kind: "MISMATCH", currency: "USD", amountPaise: "100" }),
      ],
      reviewFlags: [],
      reviewReason: null,
    }),
  ]);
  render(<OrderWorkspace request={request} />);
  expect(await screen.findByText(/USD 1\.00/, { selector: "li" })).toBeTruthy();
  type("Refund amount in USD", "1");
  type("Reason for refund", "DEMO wrong currency");
  press("Request refund");
  await waitFor(() => expect(posts(request)).toHaveLength(1));
  expect(posts(request)[0]![1]).toMatchObject({ paymentId: id });
});

it("shows which payment a refund takes money from, in its currency", async () => {
  render(
    <OrderWorkspace
      request={server([
        order({
          payments: [
            payment(),
            { ...extra, currency: "USD", amountPaise: "100" },
          ],
          refunds: [
            {
              id: flagId,
              status: "REQUESTED",
              amountPaise: "100",
              reason: "DEMO paid twice",
              cancelOrder: false,
              requestedByMe: false,
              createdAt: when,
              paymentId: other,
            },
          ],
        }),
      ])}
    />,
  );
  const row = await screen.findByText(/^Refund .*: REQUESTED/);
  expect(row.textContent).toContain("Refund USD 1.00");
  expect(row.textContent).toContain("From Extra payment pay_demo_extra");
});

it("resolves a flag with a note, which it requires", async () => {
  const request = server([order()]);
  render(<OrderWorkspace request={request} />);
  await screen.findByRole("button", { name: "Mark resolved" });
  press("Mark resolved");
  expect(screen.getByText("Write how this was resolved.")).toBeTruthy();
  expect(posts(request)).toHaveLength(0);
  type("How this was resolved", "  DEMO returned in the dashboard  ");
  press("Mark resolved");
  await waitFor(() => expect(posts(request)).toHaveLength(1));
  expect(posts(request)[0]!.slice(0, 2)).toEqual([
    `orders/${id}/review-flags/${flagId}/resolve`,
    { note: "DEMO returned in the dashboard" },
  ]);
  expect(await screen.findByText("Marked resolved.")).toBeTruthy();
});

it("offers to cancel after a refund made outside EVONE", async () => {
  const flags = [{ ...order().reviewFlags[0], reason: "UNKNOWN_REFUND" }];
  const request = server([order({ reviewFlags: flags })]);
  render(<OrderWorkspace request={request} />);
  await screen.findByRole("button", { name: "Mark resolved" });
  press("Cancel refunded order");
  await waitFor(() => expect(posts(request)).toHaveLength(1));
  expect(posts(request)[0]![0]).toBe(`orders/${id}/cancel`);
});

it("ties each note and button to its own flag", async () => {
  const flag = (flagId: string, reason: string) => ({
    ...order().reviewFlags[0],
    id: flagId,
    reason,
  });
  render(
    <OrderWorkspace
      request={server([
        order({
          reviewFlags: [
            flag(flagId, "EXTRA_PAYMENT"),
            flag(other, "UNKNOWN_REFUND"),
          ],
        }),
      ])}
    />,
  );
  const buttons = await screen.findAllByRole("button", {
    name: "Mark resolved",
  });
  const about = (element: HTMLElement) =>
    document.getElementById(element.getAttribute("aria-describedby") ?? "")
      ?.textContent;
  const expected = [
    expect.stringContaining("EXTRA_PAYMENT"),
    expect.stringContaining("UNKNOWN_REFUND"),
  ];
  expect(buttons.map(about)).toEqual(expected);
  expect(screen.getAllByLabelText("How this was resolved").map(about)).toEqual(
    expected,
  );
});

it("does not call a refused refund requested when its key is reused", async () => {
  const row = (rowId: string, status: string) => ({
    id: rowId,
    status,
    amountPaise: "500",
    reason: "DEMO reason",
    cancelOrder: false,
    requestedByMe: true,
    createdAt: when,
    paymentId: id,
  });
  // The same refund was refused once before; that one says nothing here.
  const old = row(other, "REJECTED");
  let refunds: object[] = [old];
  let attempts = 0;
  const request = vi.fn<OrderAdminRequestFn>(async (path) => {
    if (path.startsWith("orders?")) return page([order({ refunds })]);
    attempts++;
    if (attempts === 1) {
      // Stored, but the answer was lost.
      refunds = [old, row(flagId, "REQUESTED")];
      throw new Error("connection lost");
    }
    // Another admin rejected it before this repeat.
    if (attempts === 2) refunds = [old, row(flagId, "REJECTED")];
    else
      refunds = [
        ...refunds,
        row("27b7105e-4772-4827-b8a8-04b481e98d13", "REQUESTED"),
      ];
    return { data: order({ refunds }), meta: { requestId: id } };
  });
  render(<OrderWorkspace request={request} />);
  await screen.findByRole("button", { name: "Request refund" });
  const submit = async (attempt: number) => {
    type("Refund amount in rupees", "5");
    type("Reason for refund", "DEMO reason");
    press("Request refund");
    await waitFor(() => expect(posts(request)).toHaveLength(attempt));
    await idle();
  };
  await submit(1);
  await submit(2);
  expect(
    screen.getByText(/earlier request was rejected or failed/),
  ).toBeTruthy();
  expect(screen.queryByText(/^Refund requested\./)).toBeNull();
  await submit(3);
  const keys = posts(request).map(([, , key]) => key);
  expect(keys[1]).toBe(keys[0]);
  expect(keys[2]).not.toBe(keys[1]);
});

it("shows a resolved flag without a form", async () => {
  render(
    <OrderWorkspace
      request={server([
        order({
          reviewReason: null,
          reviewFlags: [
            {
              id: flagId,
              reason: "EXTRA_PAYMENT",
              paymentId: other,
              createdAt: when,
              resolvedAt: when,
              resolutionNote: "DEMO returned",
            },
          ],
        }),
      ])}
    />,
  );
  expect(await screen.findByText(/DEMO returned/)).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Mark resolved" })).toBeNull();
});

it("loads one more page however fast it is clicked", async () => {
  const request = vi.fn(async (path: string) =>
    path.includes("cursor=")
      ? page([order({ id: other })])
      : page([order()], id),
  );
  render(<OrderWorkspace request={request} />);
  const more = await screen.findByRole("button", { name: "More orders" });
  fireEvent.click(more);
  fireEvent.click(more);
  await waitFor(() =>
    expect(screen.queryByRole("button", { name: "More orders" })).toBeNull(),
  );
  expect(request).toHaveBeenCalledTimes(2);
});

it("sends the key as a header", async () => {
  const fetch = vi.fn(async (url: string, init?: RequestInit) =>
    init?.method === "GET"
      ? Response.json(page([order()]))
      : Response.json(
          {
            error: { code: "CONFLICT", message: "DEMO refused." },
            meta: { requestId: id },
          },
          { status: 409 },
        ),
  );
  vi.stubGlobal("fetch", fetch);
  render(<OrderAdminSession />);
  await screen.findByRole("button", { name: "Request refund" });
  type("Refund amount in rupees", "5");
  type("Reason for refund", "DEMO reason");
  press("Request refund");
  expect(await screen.findByText("DEMO refused.")).toBeTruthy();
  const [url, init] = fetch.mock.calls.find(([, i]) => i?.method === "POST")!;
  expect(url).toBe(`/admin/orders/api/orders/${id}/refunds`);
  expect(new Headers(init!.headers).get("idempotency-key")).toMatch(
    /^[0-9a-f-]{36}$/,
  );
});

it("keeps the orders when the chosen view is pressed again", async () => {
  render(<OrderWorkspace request={server([order()])} />);
  await screen.findByText(/Extra payment/, { selector: "li" });
  press("Needs attention");
  expect(screen.queryByText("Loading orders")).toBeNull();
  expect(screen.getByText(/Extra payment/, { selector: "li" })).toBeTruthy();
});
