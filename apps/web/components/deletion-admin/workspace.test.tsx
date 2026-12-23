// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { DeletionWorkspace } from "./workspace";

afterEach(cleanup);
const id = "00000000-0000-4000-8000-000000000002";
const meta = { requestId: "00000000-0000-4000-8000-000000000001" };
const item = {
  id,
  status: "PENDING",
  requestedAt: "2026-12-01T00:00:00.000Z",
  resolvedAt: null,
  resolutionNote: null,
  accountId: "00000000-0000-4000-8000-000000000003",
  accountStatus: "ACTIVE",
  email: "demo@example.test",
};

it("needs a reason to reject and sends the decision", async () => {
  const request = vi.fn((_path: string, body?: unknown) =>
    Promise.resolve(
      body ? {} : { data: { items: [item], nextCursor: null }, meta },
    ),
  );
  render(<DeletionWorkspace request={request} />);
  await screen.findByText("demo@example.test");
  fireEvent.click(screen.getByRole("button", { name: "Reject" }));
  await screen.findByText("Give a reason (at least 10 characters) to reject.");
  expect(request).toHaveBeenCalledTimes(1);
  fireEvent.change(screen.getByLabelText(/^Note/), {
    target: { value: "DEMO duplicate request" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Reject" }));
  await waitFor(() =>
    expect(request).toHaveBeenCalledWith(`/${id}/status`, {
      status: "REJECTED",
      reason: "DEMO duplicate request",
    }),
  );
});
