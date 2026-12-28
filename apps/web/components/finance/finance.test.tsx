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

it("drops an estimate once an input changes", () => {
  render(<EmiCalculator />);
  fill(/Loan amount/, "1,00,000");
  fill(/interest rate/, "12");
  fill(/Tenure/, "12");
  fireEvent.click(screen.getByRole("button", { name: "Estimate" }));
  screen.getByText("₹8,884.88");
  fill(/Tenure/, "24");
  expect(screen.queryByText("₹8,884.88")).toBeNull();
  screen.getByText(/Your values have changed/);
});

it("explains the formula, including a zero rate", () => {
  render(<EmiCalculator />);
  screen.getByText(/yearly rate divided by 1200/);
  screen.getByText(/rate is 0, .*loan amount divided by the number of months/);
  fill(/Loan amount/, "1,20,000");
  fill(/interest rate/, "0");
  fill(/Tenure/, "12");
  fireEvent.click(screen.getByRole("button", { name: "Estimate" }));
  screen.getByText("₹10,000.00");
});

it("focuses the first invalid calculator field", () => {
  render(<EmiCalculator />);
  fill(/Loan amount/, "1,00,000");
  fireEvent.click(screen.getByRole("button", { name: "Estimate" }));
  expect(document.activeElement).toBe(screen.getByLabelText(/interest rate/));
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

  it("focuses the first invalid field, then the unticked partners", async () => {
    const request = vi.fn(() => Promise.resolve({ data: partners, meta }));
    render(<LeadForm purpose="LOAN" request={request} />);
    const box = await screen.findByRole("checkbox");
    const send = screen.getByRole("button", { name: "Send loan request" });
    fill(/Your name/, "Synthetic Person");
    fireEvent.click(send);
    expect(document.activeElement).toBe(screen.getByLabelText("Phone number"));
    fill(/Phone number/, "9000000001");
    fill(/City/, "Testville");
    fill(/borrow/, "5,00,000");
    fill(/Months/, "36");
    fireEvent.click(send);
    expect(document.activeElement).toBe(box);
    expect(box.getAttribute("aria-invalid")).toBe("true");
    expect(
      document.getElementById(box.getAttribute("aria-describedby")!)
        ?.textContent,
    ).toMatch(/Tick each partner/);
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

it("keeps focus and announces when a consent is withdrawn", async () => {
  const lead = (withdrawnAt: string | null) =>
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
              withdrawnAt,
              status: withdrawnAt ? "CANCELLED" : "QUEUED",
            },
          ],
        },
      ],
      meta,
    });
  const fetcher = vi.fn().mockResolvedValueOnce(lead(null));
  vi.stubGlobal("fetch", fetcher);
  render(<FinanceRequests />);
  const open = () => screen.getByRole("button", { name: "Withdraw consent" });
  const confirm = () => screen.getByRole("button", { name: "Withdraw" });
  await screen.findByRole("button", { name: "Withdraw consent" });
  expect(screen.getByRole("status").textContent).toBe("");

  fireEvent.click(open());
  fireEvent.click(screen.getByRole("button", { name: "Keep as it is" }));
  expect(document.activeElement).toBe(open());

  fireEvent.click(open());
  fetcher.mockRejectedValueOnce(new Error());
  confirm().blur();
  // Records focus at the instant the message appears, before anything else runs.
  const seen = new Promise<Element | null>((resolve) => {
    const observer = new MutationObserver(() => {
      if (!screen.queryByRole("alert")) return;
      observer.disconnect();
      resolve(document.activeElement);
    });
    observer.observe(document.body, { childList: true, subtree: true });
  });
  fireEvent.click(confirm());
  expect(await seen).toBe(confirm());

  fetcher.mockResolvedValueOnce(lead("2026-12-26T20:00:00.000Z"));
  fireEvent.click(confirm());
  await waitFor(() =>
    expect(screen.getByRole("status").textContent).toBe(
      "Consent for DEMO partner withdrawn.",
    ),
  );
  expect(document.activeElement).toBe(
    screen.getByRole("heading", { level: 3 }),
  );
});
