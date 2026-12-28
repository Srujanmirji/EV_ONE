"use client";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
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
import { TakeDownForm } from "./take-down-form";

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

const VIEWS = {
  PENDING_REVIEW: {
    tab: "Pending",
    heading: "Waiting",
    empty: "No listings waiting for review",
    emptyText: "Submitted listings from other sellers appear here.",
    time: "",
  },
  PUBLISHED: {
    tab: "Published",
    heading: "Published",
    empty: "No published listings",
    emptyText: "Published listings from other sellers appear here.",
    time: "Published ",
  },
} as const;
type View = keyof typeof VIEWS;

const queuePath = (view: View, cursor?: string) => {
  const query = new URLSearchParams({
    ...(view === "PUBLISHED" ? { status: view } : {}),
    ...(cursor ? { cursor } : {}),
  }).toString();
  return query ? `?${query}` : "";
};

const DECIDED = {
  APPROVE: "Approved",
  REJECT: "Rejected",
  TAKE_DOWN: "Taken down",
} as const;

const OUTCOME = {
  approve: "Listing approved and published.",
  reject: "Listing rejected. The seller will see your reason.",
  "take-down": "Listing taken down. Buyers can no longer see it.",
} as const;

export function ReviewWorkspace({
  request,
  initialListing,
}: {
  request: ReviewRequest;
  /** A listing to open on arrival, as linked from a report. */
  initialListing?: string;
}) {
  const [view, setView] = useState<View>("PENDING_REVIEW");
  const [queue, setQueue] = useState<Queue | null>(null);
  const [listing, setListing] = useState<ModerationListing | null>(null);
  const [pending, setPending] = useState<string | null>("Loading the queue…");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const noticeRef = useRef<HTMLParagraphElement>(null);
  const queueHeading = useRef<HTMLHeadingElement>(null);
  // Focused after the commit that renders it: an animation frame can come first.
  const toFocus = useRef<{ current: HTMLElement | null } | null>(null);
  useLayoutEffect(() => {
    const target = toFocus.current?.current;
    if (!target) return;
    toFocus.current = null;
    target.focus();
  });

  const loadQueue = useCallback(
    async (which: View, cursor?: string) => {
      setQueue(
        ModerationListingListResponse.parse(
          await request(queuePath(which, cursor)),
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
      }
      // The linked listing opens even when the queue did not load.
      if (initialListing && active) {
        try {
          const linked = ModerationListingResponse.parse(
            await request(`/${initialListing}`),
          ).data;
          if (active) {
            setListing(linked);
            toFocus.current = heading;
          }
        } catch (cause) {
          if (active)
            setError(
              `The linked listing could not be opened. ${cause instanceof Error ? cause.message : ""}`,
            );
        }
      }
      if (active) setPending(null);
    })();
    return () => {
      active = false;
    };
  }, [request, initialListing]);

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
      toFocus.current = heading;
    });
  const show = (next: View) => {
    setView(next);
    // The other view's rows must not sit under this heading if loading fails.
    setQueue(null);
    setListing(null);
    void perform("Loading the queue…", async () => {
      await loadQueue(next);
      toFocus.current = queueHeading;
    });
  };
  const decide = (action: keyof typeof OUTCOME, reason?: string) => {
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
      setNotice(OUTCOME[action]);
      toFocus.current = noticeRef;
      await loadQueue(view).catch(() =>
        setError(
          "Your decision is recorded, but the queue could not refresh. Retry the list.",
        ),
      );
    });
  };

  return (
    <div className="mt-8 grid items-start gap-10 lg:grid-cols-3">
      <section aria-label="Review queue" className="space-y-5">
        <div
          role="group"
          aria-label="Which listings"
          className="flex flex-wrap gap-2"
        >
          {(Object.keys(VIEWS) as View[]).map((key) => (
            <Button
              key={key}
              variant={view === key ? "primary" : "secondary"}
              aria-pressed={view === key}
              disabled={!!pending}
              onClick={() => show(key)}
            >
              {VIEWS[key].tab}
            </Button>
          ))}
        </div>
        <h2
          ref={queueHeading}
          tabIndex={-1}
          className="scroll-mt-24 font-display text-xl font-semibold"
        >
          {VIEWS[view].heading}
        </h2>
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
                        {item.city ?? "City missing"} · {VIEWS[view].time}
                        {when(item.submittedAt)}
                      </span>
                    </Button>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState title={VIEWS[view].empty}>
                {VIEWS[view].emptyText}
              </EmptyState>
            )}
            <div className="flex flex-wrap gap-2">
              <Button
                variant="secondary"
                disabled={!!pending}
                onClick={() =>
                  void perform("Refreshing…", () => loadQueue(view))
                }
              >
                Refresh first page
              </Button>
              {queue.nextCursor ? (
                <Button
                  variant="secondary"
                  disabled={!!pending}
                  onClick={() =>
                    void perform("Loading more…", () =>
                      loadQueue(view, queue.nextCursor!),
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
            onClick={() => void perform("Retrying…", () => loadQueue(view))}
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
            {listing.declaration !== undefined ? (
              <p className="text-sm">
                {listing.declaration
                  ? `Seller declaration made ${when(listing.declaration.declaredAt)} (wording ${listing.declaration.version}).`
                  : "No seller declaration on record."}
              </p>
            ) : null}
            {listing.possibleDuplicates ? (
              <div>
                <h3 className="font-semibold">Possible duplicates</h3>
                {listing.possibleDuplicates.length ? (
                  <>
                    <p className="mt-1 text-sm text-secondary">
                      A hint only, from the same variant and year. Compare
                      before deciding.
                    </p>
                    <ul className="mt-2 divide-y divide-line border-y border-line">
                      {listing.possibleDuplicates.map((other) => (
                        <li key={other.id}>
                          <Button
                            variant="ghost"
                            disabled={!!pending}
                            onClick={() => open(other.id)}
                            className="w-full justify-start rounded-none px-2 py-3 text-left text-sm whitespace-normal"
                          >
                            <span className="min-w-0 whitespace-normal">
                              Open: {other.city ?? "City missing"} ·{" "}
                              {other.odometerKm === null
                                ? "Odometer missing"
                                : formatKilometres(other.odometerKm)}{" "}
                              · {words(other.status)}
                            </span>
                          </Button>
                        </li>
                      ))}
                    </ul>
                  </>
                ) : (
                  <p className="mt-1 text-sm text-secondary">None found.</p>
                )}
              </div>
            ) : null}
            {listing.status === "PENDING_REVIEW" ? (
              <DecisionForm
                key={`${listing.id}:${listing.version}`}
                busy={!!pending}
                onDecide={decide}
              />
            ) : listing.status === "PUBLISHED" ? (
              <TakeDownForm
                key={`${listing.id}:${listing.version}`}
                busy={!!pending}
                onTakeDown={(reason) => decide("take-down", reason)}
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
                        {DECIDED[review.decision]}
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
            with your reason. A published listing can be taken down. Every
            decision is recorded permanently.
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
