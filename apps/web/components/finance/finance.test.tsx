// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { financeEnabled } from "@/lib/finance/config";
import { paiseFrom } from "@/lib/finance/money";
import { AdminFinanceWorkspace } from "./admin-workspace";
import { EmiCalculator } from "./emi-calculator";
import { LeadForm } from "./lead-form";
import { FinanceRequests } from "./my-requests";

afterEach(cleanup);
const meta = { requestId: "00000000-0000-4000-8000-000000000001" };
const id = "00000000-0000-4000-8000-000000000002";
const fill = (label: RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

it("is off unless exactly true", () => {
  expect(financeEnabled({})).toBe(false);
  expect(financeEnabled({ FINANCE_LEADS_ENABLED: "TRUE" })).toBe(false);
  expect(financeEnabled({ FINANCE_LEADS_ENABLED: "true" })).toBe(true);
});

it("reads rupees as exact paise", () => {
  expect(paiseFrom("1,00,000.29")).toBe(10_000_029);
  expect(paiseFrom("1.005")).toBeNaN();
  expect(paiseFrom("")).toBeNaN();
});

it("estimates an EMI and explains a bad value", () => {
  render(<EmiCalculator />);
  fireEvent.click(screen.getByRole("button", { name: "Estimate" }));
  screen.getByText("Enter a yearly rate from 0 to 60.");
  fill(/Loan amount/, "1,00,000");
  fill(/interest rate/, "12");
  fill(/Tenure/, "12");
  fireEvent.click(screen.getByRole("button", { name: "Estimate" }));
  screen.getByText("₹8,884.88");
});

describe("lead form", () => {
  const partners = [{ id, name: "DEMO partner (not a real company)" }];

  it("starts unticked and sends only what was ticked", async () => {
    const request = vi.fn((_path: string, body?: unknown) =>
      Promise.resolve(body ? {} : { data: partners, meta }),
    );
    render(<LeadForm purpose="LOAN" request={request} />);
    const box = await screen.findByRole("checkbox");
    expect((box as HTMLInputElement).checked).toBe(false);
    screen.getByText(/Draft wording, pending legal review/);
    fill(/Your name/, "Synthetic Person");
    fill(/Phone number/, "9000000001");
    fill(/City/, "Testville");
    fill(/borrow/, "5,00,000");
    fill(/Months/, "36");
    const send = screen.getByRole("button", { name: "Send loan request" });
    fireEvent.click(send);
    await screen.findByText(/Tick each partner/);
    expect(request).toHaveBeenCalledTimes(1);
    fireEvent.click(box);
    fireEvent.click(send);
    await screen.findByText(/Your request is queued/);
    expect(request).toHaveBeenLastCalledWith("/leads/loan", {
      contactName: "Synthetic Person",
      contactPhone: "9000000001",
      city: "Testville",
      consentVersion: "finance-draft-1",
      consents: [{ partnerId: id, consent: true }],
      loanAmountPaise: 50_000_000,
      tenureMonths: 36,
    });
  });

  it("collects nothing when no partner is approved", async () => {
    render(
      <LeadForm
        purpose="INSURANCE"
        request={() => Promise.resolve({ data: [], meta })}
      />,
    );
    await screen.findByText("No approved partner yet");
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("offers a retry when partners cannot load", async () => {
    render(
      <LeadForm purpose="LOAN" request={() => Promise.reject(new Error())} />,
    );
    await screen.findByRole("button", { name: "Try again" });
  });
});

it("shows the staff queue without details until assigned", async () => {
  const item = {
    id,
    purpose: "LOAN",
    createdAt: "2026-12-01T20:00:00.000Z",
    consents: [],
    assignment: "NONE",
    contact: null,
  };
  const request = vi.fn((_path: string, body?: unknown) =>
    Promise.resolve(
      body ? {} : { data: { items: [item], nextCursor: null }, meta },
    ),
  );
  render(<AdminFinanceWorkspace request={request} />);
  await screen.findByText("Contact details show only to the assigned admin.");
  // 20:00 UTC is already the next day in India.
  expect(screen.getByText(/2 Dec 2026/)).toBeTruthy();
  fill(/Assign to/, "staff@example.test");
  fireEvent.click(screen.getByRole("button", { name: "Assign" }));
  await waitFor(() =>
    expect(request).toHaveBeenCalledWith(`/${id}/assign`, {
      assigneeEmail: "staff@example.test",
    }),
  );
});

it("dates a consent in Indian time", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(
      Response.json({
        data: [
          {
            id,
            purpose: "LOAN",
            createdAt: "2026-12-25T20:00:00.000Z",
            consents: [
              {
                id,
                partnerName: "DEMO partner",
                consentVersion: "finance-draft-1",
                consentedAt: "2026-12-25T20:00:00.000Z",
                withdrawnAt: null,
                status: "QUEUED",
              },
            ],
          },
        ],
        meta,
      }),
    ),
  );
  render(<FinanceRequests />);
  expect(await screen.findByText(/26 Dec 2026/)).toBeTruthy();
});
