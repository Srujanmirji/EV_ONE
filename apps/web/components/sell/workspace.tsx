"use client";
import { useEffect, useRef, useState } from "react";
import { Button, EmptyState, ErrorState, Skeleton } from "@evone/ui";
import {
  SellerListingListResponse,
  SellerListingResponse,
} from "@evone/contracts";
import type { ListingStatusRequest, SellerListing } from "@evone/contracts";
import { ListingRow } from "./listing-row";
import { SellAs } from "./sell-as";
import type { SellerRequest } from "@/lib/sell/request";
import { SellWizard } from "./wizard";
export function SellWorkspace({
  request,
  initialDraftId,
}: {
  request: SellerRequest;
  initialDraftId?: string;
}) {
  const [list, setList] = useState<
      ReturnType<typeof SellerListingListResponse.parse>["data"] | null
    >(null),
    [draft, setDraft] = useState<SellerListing | null>(null),
    [busy, setBusy] = useState(true),
    [error, setError] = useState<string | null>(null),
    [epoch, setEpoch] = useState(0),
    // Kept apart from `error`: the reload that follows must not clear it.
    [unconfirmed, setUnconfirmed] = useState<string | null>(null),
    [resumeId, setResumeId] = useState(initialDraftId),
    [sellAs, setSellAs] = useState("");
  const returned = useRef(false);
  const [opened, setOpened] = useState(false);
  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const own = SellerListingListResponse.parse(
          await request("/seller/listings"),
        ).data;
        if (active) setList(own);
        if (resumeId) {
          const row = SellerListingResponse.parse(
            await request(`/listings/${resumeId}`),
          ).data;
          if (active) setDraft(row);
        }
        if (active) setError(null);
      } catch {
        if (active)
          setError(
            "Your drafts could not load. Check sign-in, seller permissions and the API connection.",
          );
      } finally {
        if (active) setBusy(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [request, resumeId, epoch]);
  const open = async (id?: string) => {
    setBusy(true);
    setError(null);
    setUnconfirmed(null);
    try {
      const row = SellerListingResponse.parse(
        await request(
          id ? `/listings/${id}` : "/listings",
          id ? "GET" : "POST",
          id ? undefined : sellAs ? { dealerId: sellAs } : {},
        ),
      ).data;
      setOpened(true);
      setDraft(row);
    } catch {
      setError("The draft could not open. Retry when the API is available.");
    } finally {
      setBusy(false);
    }
  };
  const change = async (
    item: { id: string; version: number },
    action: ListingStatusRequest["action"],
  ) => {
    setBusy(true);
    setError(null);
    setUnconfirmed(null);
    try {
      const row = SellerListingResponse.parse(
        await request(`/listings/${item.id}/status`, "POST", {
          action,
          version: item.version,
        }),
      ).data;
      if (action === "EDIT") {
        setOpened(true);
        setDraft(row);
      } else
        setList((current) =>
          current
            ? {
                ...current,
                items: current.items.map((other) =>
                  other.id === row.id
                    ? {
                        ...other,
                        status: row.status,
                        version: row.version,
                        updatedAt: row.updatedAt,
                      }
                    : other,
                ),
              }
            : current,
        );
      setBusy(false);
    } catch {
      setUnconfirmed(
        "We could not confirm that change. Your listings have been reloaded; check the status before trying again.",
      );
      // The change may have committed even though the response was lost.
      setEpoch((value) => value + 1);
    }
  };
  if (draft)
    return (
      <SellWizard
        key={draft.id}
        takeFocus={opened}
        initial={draft}
        request={request}
        onBack={() => {
          returned.current = true;
          setResumeId(undefined);
          setDraft(null);
          setBusy(true);
          setEpoch((value) => value + 1);
          const url = new URL(window.location.href);
          url.searchParams.delete("draft");
          url.searchParams.delete("step");
          window.history.replaceState(null, "", url);
        }}
      />
    );
  return (
    <section className="mt-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h2
          // Coming back from a draft: put focus here, not on <body>.
          ref={(el) => {
            if (el && returned.current) {
              returned.current = false;
              el.focus();
            }
          }}
          tabIndex={-1}
          className="font-display text-2xl font-semibold"
        >
          Your listings
        </h2>
        <div className="flex flex-wrap items-end gap-3">
          <SellAs value={sellAs} onChange={setSellAs} />
          <Button
            disabled={busy}
            onClick={() => {
              void open();
            }}
          >
            Start a draft
          </Button>
        </div>
      </div>
      {busy ? <Skeleton label="Loading your drafts" /> : null}
      {error || unconfirmed ? (
        <ErrorState title="Drafts unavailable">
          {error ?? unconfirmed}
          <Button
            variant="secondary"
            className="mt-4"
            onClick={() => {
              // A successful retry removes this button: focus the list heading,
              // or the step heading if a linked draft opens.
              returned.current = true;
              setOpened(true);
              setBusy(true);
              setEpoch((value) => value + 1);
            }}
          >
            Retry drafts
          </Button>
        </ErrorState>
      ) : null}
      {list ? (
        <>
          {list.items.length ? (
            <ul className="divide-y divide-line border-y border-line">
              {list.items.map((item) => (
                <ListingRow
                  key={item.id}
                  item={item}
                  busy={busy}
                  onOpen={() => void open(item.id)}
                  onAction={(action) => void change(item, action)}
                />
              ))}
            </ul>
          ) : (
            <EmptyState title="No drafts yet">
              Start with your vehicle type. Drafts stay private and save to your
              account.
            </EmptyState>
          )}
          {list.nextCursor ? (
            <Button
              variant="secondary"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setError(null);
                try {
                  setList(
                    SellerListingListResponse.parse(
                      await request(
                        `/seller/listings?cursor=${list.nextCursor}`,
                      ),
                    ).data,
                  );
                } catch {
                  setError("The next draft page could not load.");
                } finally {
                  setBusy(false);
                }
              }}
            >
              Next draft page
            </Button>
          ) : null}
        </>
      ) : null}
    </section>
  );
}
