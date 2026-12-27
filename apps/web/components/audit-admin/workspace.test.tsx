// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { AuditWorkspace } from "./workspace";
import { RequestError } from "@/components/leads/request";

afterEach(cleanup);
const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const meta = { requestId: id(1) };
const event = {
  id: id(2),
  createdAt: "2026-12-01T18:30:05.000Z",
  action: "ORDER_CANCEL",
  outcome: "DENIED",
  actorId: id(3),
  resourceId: id(4),
  requestId: id(5),
};
const list = (items: object[], nextCursor: string | null = null) => ({
  data: { items, nextCursor },
  meta,
});
const change = (label: RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const click = (name: string) =>
  fireEvent.click(screen.getByRole("button", { name }));

it("shows loading, then each event in a labelled table", async () => {
  const request = vi.fn(() =>
    Promise.resolve(
      list([event, { ...event, id: id(6), actorId: null, resourceId: null }]),
    ),
  );
  render(<AuditWorkspace request={request} />);
  expect(screen.getByRole("status", { name: "Loading audit events" }));

  const table = await screen.findByRole("table");
  const [, first, second] = within(table).getAllByRole("row");
  for (const text of [
    "2 Dec 2026",
    "Order cancel",
    "Denied",
    id(3),
    id(4),
    id(5),
  ])
    expect(first!.textContent).toContain(text);
  expect(second!.textContent).toContain("Unknown");
  expect(request).toHaveBeenCalledWith("");
  expect(screen.queryByRole("button", { name: "Next page" })).toBeNull();
});

it("sends only the filled filters, with dates read as IST days", async () => {
  const request = vi.fn(() => Promise.resolve(list([])));
  render(<AuditWorkspace request={request} />);
  await screen.findByText("No matching events");

  change(/^Action/, "ORDER_CANCEL");
  change(/^Outcome/, "DENIED");
  change(/^Actor ID/, ` ${id(3)} `);
  change(/^From date/, "2026-12-01");
  change(/^To date/, "2026-12-01");
  click("Apply filters");

  await waitFor(() => expect(request).toHaveBeenCalledTimes(2));
  const [query] = request.mock.lastCall as unknown as [string];
  expect(Object.fromEntries(new URLSearchParams(query))).toEqual({
    action: "ORDER_CANCEL",
    outcome: "DENIED",
    actorId: id(3),
    from: "2026-11-30T18:30:00.000Z",
    to: "2026-12-01T18:30:00.000Z",
  });

  click("Clear filters");
  await waitFor(() => expect(request).toHaveBeenLastCalledWith(""));
  expect(screen.getByLabelText<HTMLSelectElement>(/^Action/).value).toBe("");
});

it("names a bad id beside its field and does not send it", async () => {
  const request = vi.fn(() => Promise.resolve(list([])));
  render(<AuditWorkspace request={request} />);
  await screen.findByText("No matching events");

  change(/^Record ID/, "order 12");
  click("Apply filters");

  const field = screen.getByLabelText(/^Record ID/);
  expect(field.getAttribute("aria-invalid")).toBe("true");
  expect(screen.getByText("Enter a full ID, or leave this empty."));
  expect(document.activeElement).toBe(field);
  expect(request).toHaveBeenCalledTimes(1);
});

it("says so when a year is too long to be a date", async () => {
  const request = vi.fn(() => Promise.resolve(list([])));
  render(<AuditWorkspace request={request} />);
  await screen.findByText("No matching events");

  change(/^From date/, "20261-01-01");
  click("Apply filters");

  expect(screen.getByText("Enter a valid date."));
  expect(request).toHaveBeenCalledTimes(1);
});

it("pages with the applied filters, not the unsent ones", async () => {
  const request = vi.fn((query: string) =>
    Promise.resolve(list([event], query.includes("cursor=") ? null : id(7))),
  );
  render(<AuditWorkspace request={request} />);
  await screen.findByRole("table");
  change(/^Outcome/, "DENIED");
  click("Apply filters");
  await waitFor(() =>
    expect(request).toHaveBeenLastCalledWith("?outcome=DENIED"),
  );
  await screen.findByRole("table");
  change(/^Outcome/, "ALLOWED");

  click("Next page");

  await waitFor(() =>
    expect(request).toHaveBeenLastCalledWith(`?outcome=DENIED&cursor=${id(7)}`),
  );
  // Focus stays in the results while the button's page is replaced.
  expect(document.activeElement).toBe(
    screen.getByRole("heading", { name: "Events" }),
  );
  await screen.findByRole("table");
  click("Newest events");
  await waitFor(() =>
    expect(request).toHaveBeenLastCalledWith("?outcome=DENIED"),
  );
});

it("offers a retry when the log cannot load", async () => {
  const request = vi
    .fn()
    .mockRejectedValueOnce(new RequestError(403, "Admin permission required"))
    .mockResolvedValue(list([event]));
  render(<AuditWorkspace request={request} />);
  const alert = await screen.findByRole("alert");
  expect(alert.textContent).toContain("Admin permission required");

  click("Try again");

  expect(await screen.findByRole("table"));
  expect(screen.queryByRole("alert")).toBeNull();
});
