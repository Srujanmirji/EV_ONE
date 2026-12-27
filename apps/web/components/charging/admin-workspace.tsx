"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Button, EmptyState, ErrorState, Skeleton } from "@evone/ui";
import {
  AdminChargerReportListResponse,
  type AdminChargerReport,
  type AdminChargerReportDecision,
} from "@evone/contracts";
import { when } from "./format";

/** GET without a body, POST with one. */
export type ChargerAdminRequestFn = (
  path: string,
  body?: unknown,
) => Promise<unknown>;

type View = "open" | "closed";
type List = ReturnType<typeof AdminChargerReportListResponse.parse>["data"];

const categories: Record<AdminChargerReport["category"], string> = {
  NOT_WORKING: "Not working",
  WRONG_DETAILS: "Wrong details",
  BLOCKED_ACCESS: "No access",
  NO_SUCH_STATION: "No station there",
  OTHER: "Other",
};

export function ChargerReportWorkspace({
  request,
}: {
  request: ChargerAdminRequestFn;
}) {
  const [view, setView] = useState<View>("open");
  const [list, setList] = useState<List | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const noticeRef = useRef<HTMLParagraphElement>(null);

  const load = useCallback(
    async (next: View, cursor?: string) =>
      AdminChargerReportListResponse.parse(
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
            "Reports could not load. Check your sign-in and role, then retry.",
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
  const decide = (id: string, status: AdminChargerReportDecision["status"]) =>
    void perform(async () => {
      await request(`/${id}/status`, { status });
      setNotice(
        status === "RESOLVED" ? "Report resolved." : "Report dismissed.",
      );
      requestAnimationFrame(() => noticeRef.current?.focus());
      await load(view)
        .then(setList)
        .catch(() =>
          setError(
            "Your decision is saved, but the list could not refresh. Retry the list.",
          ),
        );
    });

  return (
    <div className="max-w-reading space-y-6">
      <div role="group" aria-label="Which reports" className="flex gap-2">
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
          // A notice beside an error means only the refresh failed.
          title={notice ? "List not refreshed" : "Request not completed"}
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
                <h2 className="font-display text-xl font-semibold break-words">
                  {item.stationName ?? `Unlisted station ${item.stationId}`}
                </h2>
                <p className="font-semibold">{categories[item.category]}</p>
                <p className="text-sm text-secondary">
                  Sent {when(item.createdAt)}
                  {item.triagedAt
                    ? `, ${item.status.toLowerCase()} ${when(item.triagedAt)}`
                    : ""}
                  .
                </p>
                {item.note ? <p className="break-words">{item.note}</p> : null}
                {item.status === "OPEN" ? (
                  <div className="flex flex-wrap gap-3">
                    <Button
                      disabled={busy}
                      onClick={() => decide(item.id, "RESOLVED")}
                    >
                      Mark resolved
                    </Button>
                    <Button
                      variant="secondary"
                      disabled={busy}
                      onClick={() => decide(item.id, "DISMISSED")}
                    >
                      Dismiss
                    </Button>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState title={`No ${view} reports`}>
            {view === "open"
              ? "New reports appear here."
              : "Resolved and dismissed reports appear here."}
          </EmptyState>
        )
      ) : error ? null : (
        <Skeleton label="Loading station reports" />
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
