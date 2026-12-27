// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { FinanceRequests } from "./my-requests";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const NOT_STORED = "The exact wording you agreed to was not stored.";

function show(consentText?: string | null) {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(
      Response.json({
        data: [
          {
            id: "00000000-0000-4000-8000-000000000001",
            purpose: "LOAN",
            createdAt: "2026-12-25T20:00:00.000Z",
            consents: [
              {
                id: "00000000-0000-4000-8000-000000000002",
                partnerName: "DEMO New Name",
                consentVersion: "finance-draft-1",
                consentedAt: "2026-12-25T20:00:00.000Z",
                withdrawnAt: null,
                status: "SENT",
                ...(consentText === undefined ? {} : { consentText }),
              },
            ],
          },
        ],
        meta: { requestId: "00000000-0000-4000-8000-000000000003" },
      }),
    ),
  );
  render(<FinanceRequests />);
  return screen.findByRole("heading", { name: /DEMO New Name/ });
}

it("shows the stored wording, not one rebuilt from the partner's name", async () => {
  const agreed = "I agree that EVONE may share details with DEMO Old Name.";
  await show(agreed);
  expect(screen.getByText(agreed).tagName).toBe("BLOCKQUOTE");
  expect(screen.queryByText(NOT_STORED)).toBeNull();
});

it.each([null, undefined])(
  "says when no wording was stored (%s)",
  async (t) => {
    await show(t);
    expect(screen.getByText(NOT_STORED)).toBeTruthy();
    expect(screen.queryByText(/I agree that/)).toBeNull();
  },
);
