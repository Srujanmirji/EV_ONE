"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button, EmptyState, ErrorState, Skeleton, TextField } from "@evone/ui";
import {
  ListingRejectRequest,
  ModerationListingListResponse,
  ModerationListingResponse,
  type ModerationListing,
} from "@evone/contracts";
import {
  formatInrFromPaise,
  formatKilometres,
  formatOwnership,
} from "@/lib/format";

/** GET without a body, POST with one. */
export type ReviewRequest = (path: string, body?: unknown) => Promise<unknown>;
type Queue = ReturnType<typeof ModerationListingListResponse.parse>["data"];

const when = (iso: string) =>
  `${new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Kolkata",
  }).format(new Date(iso))} IST`;
const words = (status: string) => status.replaceAll("_", " ");

export function ReviewWorkspace({ request }: { request: ReviewRequest }) {
  const [queue, setQueue] = useState<Queue | null>(null);
  const [listing, setListing] = useState<ModerationListing | null>(null);
  const [pending, setPending] = useState<string | null>("Loading the queue…");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const noticeRef = useRef<HTMLParagraphElement>(null);

  const loadQueue = useCallback(
    async (cursor?: string) => {
      setQueue(
        ModerationListingListResponse.parse(
          await request(cursor ? `?cursor=${cursor}` : ""),
        ).data,
      );
    },
    [request],
  );
  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const result = ModerationListingListResponse.parse(
          await request(""),
        ).data;
        if (active) setQueue(result);
      } catch {
        if (active)
          setError(
            "The queue could not load. Check your sign-in, moderator role and API connection, then retry.",
          );
      } finally {
        if (active) setPending(null);
      }
    })();
    return () => {
      active = false;
    };
  }, [request]);

  const perform = async (label: string, operation: () => Promise<void>) => {
    setPending(label);
    setError(null);
    setNotice(null);
    try {
      await operation();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "The review request failed. Retry when the API is available.",
      );
    } finally {
      setPending(null);
    }
  };
  const open = (id: string) =>
    void perform("Opening listing…", async () => {
      // A failed open must not leave the previous listing's Approve button live.
      setListing(null);
      setListing(ModerationListingResponse.parse(await request(`/${id}`)).data);
      requestAnimationFrame(() => heading.current?.focus());
    });
  const decide = (action: "approve" | "reject", reason?: string) => {
    if (!listing) return;
    void perform("Recording decision…", async () => {
      setListing(
        ModerationListingResponse.parse(
          await request(`/${listing.id}/${action}`, {
            version: listing.version,
            ...(reason === undefined ? {} : { reason }),
          }),
        ).data,
      );
      setNotice(
        action === "approve"
          ? "Listing approved and published."
          : "Listing rejected. The seller will see your reason.",
      );
      requestAnimationFrame(() => noticeRef.current?.focus());
      await loadQueue().catch(() =>
        setError(
          "Your decision is recorded, but the queue could not refresh. Retry the list.",
        ),
      );
    });
  };

  return (
    <div className="mt-8 grid items-start gap-10 lg:grid-cols-3">
      <section aria-label="Review queue" className="space-y-5">
        <h2 className="font-display text-xl font-semibold">Waiting</h2>
        {queue ? (
          <>
            {queue.items.length ? (
              <ul className="divide-y divide-line border-y border-line">
                {queue.items.map((item) => (
                  <li key={item.id}>
                    <Button
                      variant="ghost"
                      disabled={!!pending}
                      aria-current={listing?.id === item.id || undefined}
                      onClick={() => open(item.id)}
                      className="w-full flex-wrap justify-start rounded-none px-2 py-4 text-left whitespace-normal aria-[current]:bg-mist"
                    >
                      <span className="w-full font-semibold break-words whitespace-normal">
                        {item.vehicle ?? "Vehicle not identified"}
                      </span>
                      <span className="w-full text-sm font-normal whitespace-normal text-secondary">
                        {item.city ?? "City missing"} · {when(item.submittedAt)}
                      </span>
                    </Button>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState title="No listings waiting for review">
                Submitted listings from other sellers appear here.
              </EmptyState>
            )}
            <div className="flex flex-wrap gap-2">
              <Button
                variant="secondary"
                disabled={!!pending}
                onClick={() => void perform("Refreshing…", () => loadQueue())}
              >
                Refresh first page
              </Button>
              {queue.nextCursor ? (
                <Button
                  variant="secondary"
                  disabled={!!pending}
                  onClick={() =>
                    void perform("Loading more…", () =>
                      loadQueue(queue.nextCursor!),
                    )
                  }
                >
                  Next page
                </Button>
              ) : null}
            </div>
          </>
        ) : pending ? (
          <Skeleton label="Loading the review queue" />
        ) : (
          <Button
            variant="secondary"
            onClick={() => void perform("Retrying…", () => loadQueue())}
          >
            Retry
          </Button>
        )}
      </section>
      <section
        aria-label="Listing under review"
        className="min-w-0 space-y-6 lg:col-span-2"
      >
        {pending ? (
          <p role="status" className="text-secondary">
            {pending}
          </p>
        ) : null}
        {error ? (
          <ErrorState title="Review action unavailable">
            <span>{error}</span>
          </ErrorState>
        ) : null}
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
        {listing ? (
          <>
            <div>
              <h2
                ref={heading}
                tabIndex={-1}
                className="scroll-mt-24 font-display text-2xl font-semibold"
              >
                {listing.vehicle ?? "Vehicle not identified"}
              </h2>
              <p className="mt-1 text-sm text-secondary">
                {words(listing.status)} · Revision {listing.version}
              </p>
            </div>
            <dl className="grid gap-x-8 border-y border-line py-2 sm:grid-cols-2">
              {(
                [
                  [
                    "Asking price",
                    listing.askingPricePaise &&
                      formatInrFromPaise(listing.askingPricePaise),
                  ],
                  ["Year", listing.year],
                  [
                    "Odometer",
                    listing.odometerKm === null
                      ? null
                      : formatKilometres(listing.odometerKm),
                  ],
                  [
                    "Ownership",
                    listing.ownershipCount &&
                      formatOwnership(listing.ownershipCount),
                  ],
                  ["City", listing.city],
                ] as const
              ).map(([term, value]) => (
                <div key={term} className="py-3">
                  <dt className="text-sm text-secondary">{term}</dt>
                  <dd className="font-semibold">{value ?? "Not provided"}</dd>
                </div>
              ))}
            </dl>
            <div>
              <h3 className="font-semibold">Seller’s condition notes</h3>
              <p className="mt-2 max-w-prose break-words whitespace-pre-wrap">
                {listing.conditionNotes ?? "Not provided"}
              </p>
            </div>
            <div>
              <h3 className="font-semibold">
                Photos attached ({listing.photos.length})
              </h3>
              {listing.previewUrls ? (
                <p className="mt-1 text-sm text-secondary">
                  Preview links expire after a minute. Reopen the listing to
                  load them again.
                </p>
              ) : (
                <p className="mt-1 text-sm text-secondary">
                  Photo storage is off, so only the seller’s descriptions are
                  shown.
                </p>
              )}
              <ul className="mt-3 grid gap-4 sm:grid-cols-2">
                {listing.photos.map((alt, index) => {
                  const url = listing.previewUrls?.[index];
                  return (
                    <li key={index} className="min-w-0 break-words">
                      {url ? (
                        <ReviewPhoto key={url} url={url} alt={alt} />
                      ) : listing.previewUrls ? (
                        <p className="mb-2 rounded-card border border-dashed border-line p-4 text-sm text-secondary">
                          No preview for this photo.
                        </p>
                      ) : null}
                      <p className="text-sm">{alt}</p>
                    </li>
                  );
                })}
              </ul>
            </div>
            {listing.status === "PENDING_REVIEW" ? (
              <DecisionForm
                key={`${listing.id}:${listing.version}`}
                busy={!!pending}
                onDecide={decide}
              />
            ) : null}
            <div>
              <h3 className="font-semibold">History</h3>
              <ol className="mt-2 divide-y divide-line border-y border-line text-sm">
                {listing.history.map((entry) => (
                  <li key={entry.version} className="py-3">
                    <span className="font-semibold">
                      {words(entry.toStatus)}
                    </span>
                    {" · Revision "}
                    {entry.version} ·{" "}
                    <time dateTime={entry.at}>{when(entry.at)}</time>
                    <span className="mt-1 block break-all text-secondary">
                      Account: {entry.actorId}
                    </span>
                  </li>
                ))}
              </ol>
            </div>
            {listing.reviews.length ? (
              <div>
                <h3 className="font-semibold">Past decisions</h3>
                <ul className="mt-2 divide-y divide-line border-y border-line text-sm">
                  {listing.reviews.map((review) => (
                    <li key={review.at} className="py-3">
                      <span className="font-semibold">
                        {review.decision === "APPROVE"
                          ? "Approved"
                          : "Rejected"}
                      </span>
                      {" · "}
                      <time dateTime={review.at}>{when(review.at)}</time>
                      {review.reason ? (
                        <span className="mt-1 block break-words">
                          {review.reason}
                        </span>
                      ) : null}
                      <span className="mt-1 block break-all text-secondary">
                        Account: {review.reviewerId}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </>
        ) : (
          <EmptyState title="Choose a listing to review">
            Approving publishes the listing. Rejecting returns it to the seller
            with your reason. Both are recorded permanently.
          </EmptyState>
        )}
      </section>
    </div>
  );
}

function DecisionForm({
  busy,
  onDecide,
}: {
  busy: boolean;
  onDecide: (action: "approve" | "reject", reason?: string) => void;
}) {
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string>();
  return (
    <form
      noValidate
      className="space-y-5 rounded-card border border-control bg-paper p-6"
      onSubmit={(event) => {
        event.preventDefault();
        const parsed = ListingRejectRequest.shape.reason.safeParse(reason);
        setError(parsed.error?.issues[0]?.message);
        if (parsed.success) onDecide("reject", parsed.data);
      }}
    >
      <h3 className="font-display text-xl font-semibold">Your decision</h3>
      <Button type="button" disabled={busy} onClick={() => onDecide("approve")}>
        Approve and publish
      </Button>
      <div className="space-y-4 border-t border-line pt-5">
        <TextField
          label="Reason for rejecting"
          hint="The seller sees this. At least 10 characters."
          name="reason"
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          // Enter must not record a permanent decision.
          onKeyDown={(event) => {
            if (event.key === "Enter") event.preventDefault();
          }}
          maxLength={500}
          disabled={busy}
          error={error}
        />
        <Button type="submit" variant="secondary" disabled={busy}>
          Reject
        </Button>
      </div>
    </form>
  );
}

function ReviewPhoto({ url, alt }: { url: string; alt: string }) {
  const [failed, setFailed] = useState(false);
  if (failed)
    return (
      <div className="mb-2 space-y-2 rounded-card border border-dashed border-line p-4">
        <p role="status" className="text-sm text-secondary">
          This preview could not be loaded. Reopen the listing if the link has
          expired.
        </p>
        <Button variant="secondary" onClick={() => setFailed(false)}>
          Try again
        </Button>
      </div>
    );
  return (
    // Signed, expiring link: the image optimizer must not cache it.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={url}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className="mb-2 aspect-[4/3] w-full rounded-card bg-mist object-contain"
    />
  );
}
