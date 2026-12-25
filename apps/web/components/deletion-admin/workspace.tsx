"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Button, EmptyState, ErrorState, Skeleton, TextField } from "@evone/ui";
import {
  AdminDeletionDecision,
  AdminDeletionListResponse,
  type AdminDeletionRequest,
} from "@evone/contracts";

/** GET without a body, POST with one. */
export type DeletionAdminRequestFn = (
  path: string,
  body?: unknown,
) => Promise<unknown>;

type View = "open" | "closed";
type List = ReturnType<typeof AdminDeletionListResponse.parse>["data"];

const statusLabels = {
  PENDING: "Waiting",
  IN_PROGRESS: "In progress",
  COMPLETED: "Done",
  REJECTED: "Rejected",
  CANCELLED: "Cancelled by the person",
} as const;
const done = {
  IN_PROGRESS: "Marked in progress.",
  COMPLETED:
    "Marked done. Any finance request contact details were erased. Nothing else was.",
  REJECTED: "Request rejected.",
} as const;

const when = (iso: string) =>
  `${new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Kolkata",
  }).format(new Date(iso))} IST`;

export function DeletionWorkspace({
  request,
}: {
  request: DeletionAdminRequestFn;
}) {
  const [view, setView] = useState<View>("open");
  const [list, setList] = useState<List | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const noticeRef = useRef<HTMLParagraphElement>(null);

  const load = useCallback(
    async (next: View, cursor?: string) =>
      AdminDeletionListResponse.parse(
        await request(`?view=${next}${cursor ? `&cursor=${cursor}` : ""}`),
      ).data,
    [request],
  );
  const perform = async (operation: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await operation();
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Something went wrong. Retry.",
      );
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    let active = true;
    load("open")
      .then((result) => {
        if (active) setList(result);
      })
      .catch(() => {
        if (active)
          setError(
            "Requests could not load. Check your sign-in and admin role, then retry.",
          );
      });
    return () => {
      active = false;
    };
  }, [load]);

  const show = (next: View) =>
    void perform(async () => {
      setView(next);
      setList(null);
      setList(await load(next));
    });
  const decide = (id: string, decision: AdminDeletionDecision) =>
    void perform(async () => {
      await request(`/${id}/status`, decision);
      setNotice(done[decision.status]);
      requestAnimationFrame(() => noticeRef.current?.focus());
      setList(await load(view));
    });

  return (
    <div className="max-w-reading space-y-6">
      <div role="group" aria-label="Which requests" className="flex gap-2">
        {(["open", "closed"] as const).map((value) => (
          <Button
            key={value}
            variant={view === value ? "primary" : "secondary"}
            aria-pressed={view === value}
            disabled={busy}
            onClick={() => show(value)}
          >
            {value === "open" ? "Open" : "Closed"}
          </Button>
        ))}
      </div>
      {notice ? (
        <p
          ref={noticeRef}
          tabIndex={-1}
          role="status"
          className="scroll-mt-24 rounded-card bg-mist p-4"
        >
          {notice}
        </p>
      ) : null}
      {error ? (
        <ErrorState
          title="Request not completed"
          action={<Button onClick={() => show(view)}>Reload list</Button>}
        >
          {error}
        </ErrorState>
      ) : null}
      {list ? (
        list.items.length ? (
          <ul className="divide-y divide-line border-y border-line">
            {list.items.map((item) => (
              <li key={item.id} className="space-y-3 py-6">
                <Request
                  item={item}
                  busy={busy}
                  onDecide={(decision) => decide(item.id, decision)}
                />
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState title={`No ${view} requests`}>
            {view === "open"
              ? "New requests appear here."
              : "Done, rejected and cancelled requests appear here."}
          </EmptyState>
        )
      ) : error ? null : (
        <Skeleton label="Loading deletion requests" />
      )}
      {list?.nextCursor ? (
        <Button
          variant="secondary"
          disabled={busy}
          onClick={() =>
            void perform(async () =>
              setList(await load(view, list.nextCursor!)),
            )
          }
        >
          Next page
        </Button>
      ) : null}
    </div>
  );
}

function Request({
  item,
  busy,
  onDecide,
}: {
  item: AdminDeletionRequest;
  busy: boolean;
  onDecide: (decision: AdminDeletionDecision) => void;
}) {
  const [error, setError] = useState<string>();
  const open = item.status === "PENDING" || item.status === "IN_PROGRESS";
  return (
    <>
      <h2 className="font-display text-xl font-semibold break-all">
        {item.email ?? "Email not held here"}
      </h2>
      <p className="text-sm font-semibold">{statusLabels[item.status]}</p>
      <p className="text-sm break-all text-secondary">
        Account {item.accountId} ({item.accountStatus.toLowerCase()}). Asked{" "}
        <time dateTime={item.requestedAt}>{when(item.requestedAt)}</time>
        {item.resolvedAt ? `, closed ${when(item.resolvedAt)}` : ""}.
      </p>
      {item.resolutionNote ? (
        <p className="break-words">Admin note: {item.resolutionNote}</p>
      ) : null}
      {open ? (
        <form
          noValidate
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            const form = new FormData(
              event.currentTarget,
              (event.nativeEvent as SubmitEvent).submitter,
            );
            const reason = String(form.get("reason")).trim();
            const parsed = AdminDeletionDecision.safeParse({
              status: form.get("status"),
              ...(reason ? { reason } : {}),
            });
            if (!parsed.success) {
              setError(
                reason
                  ? "A note needs at least 10 characters."
                  : "Give a reason (at least 10 characters) to reject.",
              );
              return;
            }
            setError(undefined);
            onDecide(parsed.data);
          }}
        >
          <TextField
            label="Note"
            hint="Required to reject. Only admins see it. Leave out personal details."
            name="reason"
            maxLength={500}
            disabled={busy}
            error={error}
            onKeyDown={(event) => {
              if (event.key === "Enter") event.preventDefault();
            }}
          />
          <div className="flex flex-wrap gap-3">
            {item.status === "PENDING" ? (
              <Button
                type="submit"
                name="status"
                value="IN_PROGRESS"
                disabled={busy}
              >
                Mark in progress
              </Button>
            ) : null}
            <Button
              type="submit"
              name="status"
              value="COMPLETED"
              variant="secondary"
              disabled={busy}
            >
              Mark done
            </Button>
            <Button
              type="submit"
              name="status"
              value="REJECTED"
              variant="secondary"
              disabled={busy}
            >
              Reject
            </Button>
          </div>
        </form>
      ) : null}
    </>
  );
}
