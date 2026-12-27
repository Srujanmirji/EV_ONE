"use client";
import { useState } from "react";
import { Button } from "@evone/ui";
import type {
  ListingStatusRequest,
  SellerListingListResponse,
} from "@evone/contracts";

type Item = SellerListingListResponse["data"]["items"][number];
type Action = ListingStatusRequest["action"];

const statusLabel: Record<Item["status"], string> = {
  DRAFT: "Draft",
  PENDING_REVIEW: "In review",
  PUBLISHED: "Live",
  REJECTED: "Changes needed",
  ARCHIVED: "Taken down",
  SOLD: "Sold",
};
const confirmations: Record<Action, { text: string; yes: string }> = {
  EDIT: {
    text: "Editing takes this listing off EVONE. It goes live again only after you resubmit it and it passes review.",
    yes: "Yes, edit it",
  },
  MARK_SOLD: {
    text: "This takes the listing off EVONE for good. A sold listing cannot be relisted.",
    yes: "Yes, it is sold",
  },
  ARCHIVE: {
    text: "This takes the listing off EVONE. You can edit and resubmit it later.",
    yes: "Yes, take it down",
  },
};
const actions: Partial<Record<Item["status"], [Action, string][]>> = {
  PUBLISHED: [
    ["EDIT", "Edit"],
    ["MARK_SOLD", "Mark as sold"],
    ["ARCHIVE", "Take down"],
  ],
  ARCHIVED: [["EDIT", "Edit and relist"]],
};

export function ListingRow({
  item,
  busy,
  onOpen,
  onAction,
}: {
  item: Item;
  busy: boolean;
  onOpen: () => void;
  onAction: (action: Action) => void;
}) {
  const [confirming, setConfirming] = useState<Action | null>(null);
  const label = item.label ?? "New vehicle draft";
  return (
    <li tabIndex={-1} className="space-y-4 py-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h3 className="font-semibold">{label}</h3>
          <p role="status" className="text-sm text-secondary">
            {statusLabel[item.status]} · Revision {item.version}
          </p>
        </div>
        {confirming ? null : (
          <div className="flex flex-wrap gap-2">
            {item.status !== "PUBLISHED" && item.status !== "SOLD" ? (
              <Button variant="secondary" disabled={busy} onClick={onOpen}>
                {item.status === "DRAFT" || item.status === "REJECTED"
                  ? "Open draft"
                  : "Open"}
              </Button>
            ) : null}
            {actions[item.status]?.map(([action, text]) => (
              <Button
                key={action}
                variant="secondary"
                disabled={busy}
                onClick={() => setConfirming(action)}
              >
                {text}
              </Button>
            ))}
          </div>
        )}
      </div>
      {confirming ? (
        <div
          ref={(node) => node?.focus()}
          tabIndex={-1}
          role="group"
          aria-label={`Confirm change to ${label}`}
          className="space-y-3 rounded-field bg-mist p-4"
        >
          <p className="max-w-prose text-sm">
            {confirmations[confirming].text}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              disabled={busy}
              onClick={(event) => {
                const row = event.currentTarget.closest("li");
                setConfirming(null);
                row?.focus();
                onAction(confirming);
              }}
            >
              {confirmations[confirming].yes}
            </Button>
            <Button
              variant="secondary"
              disabled={busy}
              onClick={(event) => {
                const row = event.currentTarget.closest("li");
                setConfirming(null);
                row?.focus();
              }}
            >
              Cancel
            </Button>
          </div>
        </div>
      ) : null}
    </li>
  );
}
