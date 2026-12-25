"use client";

import {
  AdminFinanceAssignRequest,
  AdminFinanceLeadListResponse,
  type AdminFinanceLead,
} from "@evone/contracts";
import { Button, EmptyState, ErrorState, Skeleton, TextField } from "@evone/ui";
import { useCallback, useEffect, useState } from "react";
import { formatReviewDate } from "@/lib/format";
import { formatPaise } from "@/lib/savings-form";
import type { FinanceRequestFn } from "./lead-form";

type List = ReturnType<typeof AdminFinanceLeadListResponse.parse>["data"];

const failure =
  "Requests could not load. Check your sign-in and admin role, then retry.";

export function AdminFinanceWorkspace({
  request,
}: {
  request: FinanceRequestFn;
}) {
  const [list, setList] = useState<List | null>(null);
  const [cursor, setCursor] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const fetchPage = useCallback(
    async (at?: string) =>
      AdminFinanceLeadListResponse.parse(
        await request(at ? `?cursor=${at}` : ""),
      ).data,
    [request],
  );
  const load = async (at?: string) => {
    setError("");
    try {
      const data = await fetchPage(at);
      setCursor(at);
      setList(data);
    } catch {
      setError(failure);
    }
  };
  useEffect(() => {
    let active = true;
    fetchPage()
      .then((data) => {
        if (active) setList(data);
      })
      .catch(() => {
        if (active) setError(failure);
      });
    return () => {
      active = false;
    };
  }, [fetchPage]);

  async function assign(id: string, assigneeEmail: string | null) {
    setBusy(true);
    setError("");
    try {
      await request(`/${id}/assign`, { assigneeEmail });
      await load(cursor);
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Something went wrong. Retry.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="max-w-reading space-y-6">
      {error ? (
        <ErrorState
          title="Request not completed"
          action={<Button onClick={() => void load(cursor)}>Reload</Button>}
        >
          {error}
        </ErrorState>
      ) : null}
      {list ? (
        list.items.length ? (
          <ul className="divide-y divide-line border-y border-line">
            {list.items.map((item) => (
              <li key={item.id} className="space-y-3 py-6">
                <Lead
                  item={item}
                  busy={busy}
                  onAssign={(email) => void assign(item.id, email)}
                />
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState title="No requests">New requests appear here.</EmptyState>
        )
      ) : error ? null : (
        <Skeleton label="Loading requests" />
      )}
      {list?.nextCursor ? (
        <Button variant="secondary" onClick={() => void load(list.nextCursor!)}>
          Next page
        </Button>
      ) : null}
    </div>
  );
}

const assignments = {
  NONE: "Not assigned",
  YOU: "Assigned to you",
  SOMEONE_ELSE: "Assigned to another admin",
} as const;

function Lead({
  item,
  busy,
  onAssign,
}: {
  item: AdminFinanceLead;
  busy: boolean;
  onAssign: (email: string | null) => void;
}) {
  const [error, setError] = useState<string>();
  const { contact } = item;
  return (
    <>
      <h2 className="font-display text-xl font-semibold">
        {item.purpose === "LOAN" ? "Loan" : "Insurance"} request,{" "}
        {formatReviewDate(item.createdAt)}
      </h2>
      <p className="text-sm font-semibold">{assignments[item.assignment]}</p>
      <ul className="text-sm text-secondary">
        {item.consents.map((consent) => (
          <li key={consent.id} className="break-words">
            {consent.partnerName}: {consent.status.toLowerCase()}
            {consent.withdrawnAt ? ", consent withdrawn" : ""}
          </li>
        ))}
      </ul>
      {contact ? (
        <p className="break-words">
          {contact.name}, {contact.phone}, {contact.city}
          {contact.vehicle ? `, ${contact.vehicle}` : ""}
          {contact.loanAmountPaise !== null
            ? `, ${formatPaise(contact.loanAmountPaise)} over ${contact.tenureMonths} months`
            : ""}
        </p>
      ) : (
        <p className="text-sm text-secondary">
          {item.assignment === "YOU"
            ? "Contact details were erased."
            : "Contact details show only to the assigned admin."}
        </p>
      )}
      <form
        noValidate
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          const email = String(
            new FormData(event.currentTarget).get("email"),
          ).trim();
          const parsed = AdminFinanceAssignRequest.safeParse({
            assigneeEmail: email,
          });
          setError(parsed.success ? undefined : "Enter a sign-in email.");
          if (parsed.success) onAssign(email);
        }}
      >
        <TextField
          label="Assign to (another admin's email)"
          name="email"
          type="email"
          autoComplete="off"
          error={error}
        />
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={busy}>
            Assign
          </Button>
          {item.assignment !== "NONE" ? (
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => onAssign(null)}
            >
              Remove assignment
            </Button>
          ) : null}
        </div>
      </form>
    </>
  );
}
