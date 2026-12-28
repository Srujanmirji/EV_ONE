// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ChargerReportWorkspace } from "./admin-workspace";
import { ReportForm } from "./report-form";

afterEach(() => {
  cleanup();
  sessionStorage.clear();
  vi.unstubAllGlobals();
});

it("says sign-in is needed before the form and focuses the invalid field", () => {
  const { container } = render(<ReportForm stationId="demo-one" />);
  const notice = screen.getByText("You need to sign in to send a report.");
  const form = container.querySelector("form")!;
  expect(notice.compareDocumentPosition(form)).toBe(
    Node.DOCUMENT_POSITION_FOLLOWING,
  );

  fireEvent.change(screen.getByLabelText("What is wrong"), {
    target: { value: "OTHER" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Send report" }));
  expect(document.activeElement).toBe(screen.getByLabelText("Details"));
});

it("says the decision was saved when only the refresh failed", async () => {
  const item = {
    id: "00000000-0000-4000-8000-000000000002",
    stationId: "demo-one",
    provider: "demo",
    stationName: "DEMO One (fictional)",
    category: "NOT_WORKING",
    note: null,
    status: "OPEN",
    createdAt: "2026-12-25T00:00:00.000Z",
    triagedAt: null,
  };
  const request = vi
    .fn()
    .mockResolvedValueOnce({
      data: { items: [item], nextCursor: null },
      meta: { requestId: "00000000-0000-4000-8000-000000000001" },
    })
    .mockResolvedValueOnce({})
    .mockRejectedValue(new Error("Request failed"));
  render(<ChargerReportWorkspace request={request} />);

  fireEvent.click(await screen.findByRole("button", { name: "Mark resolved" }));

  await screen.findByText(
    "Your decision is saved, but the list could not refresh. Retry the list.",
  );
  expect(screen.queryByText("Request not completed")).toBeNull();
  expect(screen.getByText("Report resolved.")).toBeTruthy();
});

it("brings a signed-out driver back to the station and the typed report", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json({}, { status: 401 })),
  );
  const details = () => screen.getByLabelText<HTMLTextAreaElement>("Details");
  const category = () =>
    screen.getByLabelText<HTMLSelectElement>("What is wrong");

  const first = render(<ReportForm stationId="demo-one" />);
  fireEvent.change(category(), { target: { value: "OTHER" } });
  fireEvent.change(details(), { target: { value: "DEMO cable is cut" } });
  fireEvent.click(screen.getByRole("button", { name: "Send report" }));
  const link = await screen.findByRole("link", { name: "Sign in to EVONE" });
  expect(link.getAttribute("href")).toBe("/login?next=%2Fcharging%2Fdemo-one");
  first.unmount();

  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json({})),
  );
  render(<ReportForm stationId="demo-one" />);
  expect(details().value).toBe("DEMO cable is cut");
  expect(category().value).toBe("OTHER");
  fireEvent.click(screen.getByRole("button", { name: "Send report" }));
  await screen.findByRole("status");
  expect(sessionStorage.length).toBe(0);
});
