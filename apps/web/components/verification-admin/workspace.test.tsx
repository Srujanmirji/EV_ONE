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
import { VerificationWorkspace, type VerificationRequest } from "./workspace";

const id = "27b7105e-4772-4827-b8a8-04b481e98d10";
const at = "2026-11-04T06:00:00.000Z";
const envelope = (data: unknown) => ({ data, meta: { requestId: id } });
const record = (canApprove: boolean) => ({
  id,
  listingId: id,
  listingSlug: "demo-listing",
  vehicle: "DEMO Scooter",
  year: 2024,
  status: "PENDING",
  issuer: "DEMO Labs",
  method: "DEMO method",
  evidenceRef: "private/DEMO",
  inspectedOn: "2026-11-01",
  expiresAt: at,
  createdById: id,
  createdAt: at,
  approverId: null,
  approvedAt: null,
  revokedById: null,
  revokedAt: null,
  badgeShowing: false,
  canApprove,
});
const api = (canApprove: boolean) =>
  vi.fn<VerificationRequest>().mockImplementation((path, body) => {
    if (body) return Promise.resolve({});
    return Promise.resolve(
      envelope(
        path.startsWith("verifications")
          ? { items: [record(canApprove)], nextCursor: null }
          : { items: [] },
      ),
    );
  });

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it("offers no approval for your own submission", async () => {
  render(<VerificationWorkspace request={api(false)} />);
  await screen.findByRole("heading", { name: /DEMO Scooter/ });
  expect(screen.queryByRole("button", { name: "Approve" })).toBeNull();
  expect(screen.getByRole("button", { name: "Revoke" })).toBeTruthy();
  expect(screen.getByText("No partners registered")).toBeTruthy();
});

it("approves, and revokes only after confirmation", async () => {
  const request = api(true);
  const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
  render(<VerificationWorkspace request={request} />);
  fireEvent.click(await screen.findByRole("button", { name: "Revoke" }));
  expect(confirm).toHaveBeenCalled();
  expect(request).not.toHaveBeenCalledWith(
    `verifications/${id}/revoke`,
    expect.anything(),
  );
  fireEvent.click(screen.getByRole("button", { name: "Approve" }));
  await waitFor(() =>
    expect(request).toHaveBeenCalledWith(`verifications/${id}/approve`, {}),
  );
});

it("shows the reason when the API refuses", async () => {
  const request = vi
    .fn<VerificationRequest>()
    .mockRejectedValue(new Error("Active moderator permission required"));
  render(<VerificationWorkspace request={request} />);
  expect((await screen.findByRole("alert")).textContent).toContain(
    "Active moderator permission required",
  );
});

it("shows the partner ID that a signed report must carry", async () => {
  const partnerId = "5f0c2f6e-93f5-4a53-9d5e-0a9a3f0f7c11";
  const request = vi.fn<VerificationRequest>().mockImplementation((path) =>
    Promise.resolve(
      envelope(
        path.startsWith("verifications")
          ? { items: [], nextCursor: null }
          : {
              items: [
                {
                  id: partnerId,
                  name: "DEMO Labs",
                  publicKey: "DEMO-key",
                  status: "ACTIVE",
                  createdById: id,
                  approvedById: id,
                  canActivate: false,
                },
              ],
            },
      ),
    ),
  );
  render(<VerificationWorkspace request={request} />);
  expect(await screen.findByText(`Partner ID ${partnerId}`)).toBeTruthy();
});
