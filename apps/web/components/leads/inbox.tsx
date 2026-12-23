"use client";

import {
  SellerEnquiryListResponse,
  type SellerEnquiry,
  type SellerEnquiryAction,
} from "@evone/contracts";
import { Button, Card, EmptyState, ErrorState, Skeleton } from "@evone/ui";
import { useEffect, useRef, useState } from "react";
import { LocalWorkspaceSession } from "@/components/auth-spike/workspace-session";
import { formatReviewDate } from "@/lib/format";
import { privateRequest } from "./request";

const statusLabel: Partial<Record<SellerEnquiry["status"], string>> = {
  NEW: "New",
  NOTIFIED: "New",
  ACKNOWLEDGED: "In progress",
  CLOSED: "Closed",
};

function Lead({
  lead,
  busy,
  act,
}: {
  lead: SellerEnquiry;
  busy: boolean;
  act: (id: string, action: SellerEnquiryAction) => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const run = (action: SellerEnquiryAction) => () => act(lead.id, action);
  return (
    <Card className="flex flex-col gap-4 p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-display text-lg font-semibold break-words">
          {lead.vehicle}
        </h2>
        <p className="text-sm text-secondary">
          <span className="font-semibold text-ink">
            {statusLabel[lead.status]}
          </span>{" "}
          · {formatReviewDate(lead.createdAt)}
        </p>
      </div>
      <p className="max-w-prose break-words whitespace-pre-line">
        {lead.message}
      </p>
      {lead.email ? (
        <a
          href={`mailto:${lead.email}`}
          className="inline-flex min-h-11 items-center self-start font-semibold break-all underline underline-offset-4"
        >
          Email {lead.email}
        </a>
      ) : null}
      {lead.phone ? (
        <a
          href={`tel:+91${lead.phone}`}
          className="inline-flex min-h-11 items-center self-start font-semibold underline underline-offset-4"
        >
          Call {lead.phone}
        </a>
      ) : null}
      {confirming ? (
        <div
          ref={(node) => node?.focus()}
          tabIndex={-1}
          role="group"
          aria-label="Confirm blocking this buyer"
          className="flex flex-col gap-3 border-t border-line pt-4"
        >
          <p className="text-sm">
            This removes all of this buyer&apos;s enquiries from your inbox and
            stops them contacting you here. It cannot be undone.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button disabled={busy} onClick={run("BLOCK")}>
              Confirm block
            </Button>
            <Button
              variant="secondary"
              disabled={busy}
              onClick={(event) => {
                const item = event.currentTarget.closest("li");
                setConfirming(false);
                item?.focus();
              }}
            >
              Cancel
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2 border-t border-line pt-4">
          {lead.status === "NEW" || lead.status === "NOTIFIED" ? (
            <Button disabled={busy} onClick={run("ACKNOWLEDGE")}>
              Mark in progress
            </Button>
          ) : null}
          {lead.status !== "CLOSED" ? (
            <Button variant="secondary" disabled={busy} onClick={run("CLOSE")}>
              Close
            </Button>
          ) : null}
          <Button variant="secondary" disabled={busy} onClick={run("SPAM")}>
            Report spam
          </Button>
          <Button
            variant="secondary"
            disabled={busy}
            onClick={() => setConfirming(true)}
          >
            Block buyer
          </Button>
        </div>
      )}
    </Card>
  );
}

export function SellerInbox() {
  const [leads, setLeads] = useState<SellerEnquiry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const region = useRef<HTMLDivElement>(null);

  const [version, setVersion] = useState(0);
  const load = () => setVersion((current) => current + 1);
  useEffect(() => {
    let active = true;
    privateRequest("/seller/enquiries/api")
      .then((data) => SellerEnquiryListResponse.parse(data).data)
      .then(
        (rows) => {
          if (active) setLeads(rows);
        },
        () => {
          if (!active) return;
          setLeads(null);
          setError("Your enquiries could not be loaded.");
        },
      );
    return () => {
      active = false;
    };
  }, [version]);

  async function act(id: string, action: SellerEnquiryAction) {
    setBusy(true);
    setError(null);
    try {
      await privateRequest(`/seller/enquiries/api/${id}/status`, "POST", {
        action,
      });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Retry shortly.");
    }
    load();
    setBusy(false);
    // The acted-on card remounts or disappears; keep keyboard users in the list.
    region.current?.focus();
  }

  if (!leads)
    return error ? (
      <ErrorState
        title="Enquiries are unavailable"
        action={
          <Button
            onClick={() => {
              setError(null);
              load();
            }}
          >
            Try again
          </Button>
        }
      >
        {error}
      </ErrorState>
    ) : (
      <Skeleton label="Loading your enquiries" />
    );
  return (
    <div ref={region} tabIndex={-1} className="flex flex-col gap-4">
      {error ? (
        <p role="alert" className="text-sm font-medium text-danger">
          {error}
        </p>
      ) : null}
      {leads.length === 0 ? (
        <EmptyState title="No enquiries yet">
          When a buyer contacts you about a published listing, it appears here.
        </EmptyState>
      ) : (
        <ul className="flex flex-col gap-4">
          {leads.map((lead) => (
            <li key={`${lead.id}:${lead.status}`} tabIndex={-1}>
              <Lead
                lead={lead}
                busy={busy}
                act={(id, action) => void act(id, action)}
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function SellerInboxSession() {
  return (
    <LocalWorkspaceSession destination="/seller/enquiries">
      <SellerInbox />
    </LocalWorkspaceSession>
  );
}
