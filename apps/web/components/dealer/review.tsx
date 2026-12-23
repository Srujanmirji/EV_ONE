"use client";

import { AdminDealerListResponse, type AdminDealer } from "@evone/contracts";
import { Button, Card, EmptyState, TextField } from "@evone/ui";
import type { FormEvent } from "react";
import { LocalWorkspaceSession } from "@/components/auth-spike/workspace-session";
import { formatReviewDate } from "@/lib/format";
import { ResourceView } from "./resource-view";
import { useResource } from "./use-resource";

function Application({
  dealer,
  busy,
  decide,
}: {
  dealer: AdminDealer;
  busy: boolean;
  decide: (body: object) => void;
}) {
  const approve = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    decide({
      action: "APPROVE",
      ...Object.fromEntries(new FormData(event.currentTarget)),
    });
  };
  const refuse = (action: "REJECT" | "SUSPEND") => {
    return (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      const reason = String(new FormData(event.currentTarget).get("reason"));
      if (window.confirm(`${action === "REJECT" ? "Reject" : "Suspend"}?`))
        decide({ action, reason });
    };
  };
  return (
    <Card className="flex flex-col gap-5 p-5 sm:p-8">
      <div>
        <h2 className="font-display text-xl font-semibold break-words">
          {dealer.displayName}
        </h2>
        <p className="text-sm break-words text-secondary">
          <span className="font-semibold text-ink">
            {dealer.status.toLowerCase()}
          </span>{" "}
          · {dealer.legalName ?? "no legal name"} · {dealer.city} ·{" "}
          {dealer.contactPhone ?? "no contact"} · applied{" "}
          {formatReviewDate(dealer.appliedAt)}
        </p>
        <p className="mt-2 text-sm">
          {dealer.verification
            ? `Current check: ${dealer.verification.scope}, valid until ${formatReviewDate(dealer.verification.expiresAt)}`
            : "No current verification."}
        </p>
        {dealer.reviewReason ? (
          <p className="mt-2 text-sm">Reason: {dealer.reviewReason}</p>
        ) : null}
      </div>
      {dealer.status === "REJECTED" ? null : (
        <form onSubmit={approve} className="flex flex-col gap-4">
          <TextField
            label="What you checked"
            name="verifiedScope"
            required
            minLength={2}
            maxLength={500}
          />
          <TextField
            label="Checked on"
            name="verifiedOn"
            type="date"
            required
          />
          <TextField
            label="Valid until"
            name="expiresOn"
            type="date"
            required
          />
          <Button type="submit" disabled={busy} className="self-start">
            {dealer.status === "PENDING"
              ? "Record check and approve"
              : dealer.status === "SUSPENDED"
                ? "Record check and reinstate"
                : "Renew check"}
          </Button>
        </form>
      )}
      {dealer.status === "PENDING" || dealer.status === "APPROVED" ? (
        <form
          onSubmit={refuse(dealer.status === "PENDING" ? "REJECT" : "SUSPEND")}
          className="flex flex-col gap-4 border-t border-line pt-4"
        >
          <TextField
            label="Reason (shown to the dealer)"
            name="reason"
            required
            minLength={2}
            maxLength={500}
          />
          <Button
            type="submit"
            variant="secondary"
            disabled={busy}
            className="self-start"
          >
            {dealer.status === "PENDING" ? "Reject" : "Suspend"}
          </Button>
        </form>
      ) : null}
    </Card>
  );
}

export function DealerReviewQueue() {
  const queue = useResource("/admin/dealers/api", AdminDealerListResponse);
  return (
    <ResourceView resource={queue} label="Dealer review">
      {(dealers) =>
        dealers.length === 0 ? (
          <EmptyState title="No dealer applications">
            New applications appear here.
          </EmptyState>
        ) : (
          <ul className="flex flex-col gap-4">
            {dealers.map((dealer) => (
              <li key={`${dealer.dealerId}:${dealer.status}`}>
                <Application
                  dealer={dealer}
                  busy={queue.busy}
                  decide={(body) =>
                    void queue.run(
                      `/admin/dealers/api/${dealer.dealerId}/decision`,
                      body,
                    )
                  }
                />
              </li>
            ))}
          </ul>
        )
      }
    </ResourceView>
  );
}

export function DealerReviewSession() {
  return (
    <LocalWorkspaceSession destination="/admin/dealers">
      <DealerReviewQueue />
    </LocalWorkspaceSession>
  );
}
