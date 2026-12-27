"use client";

import { ErrorEnvelope, ListingParams } from "@evone/contracts";
import { useSearchParams } from "next/navigation";
import { LocalWorkspaceSession } from "@/components/auth/workspace-session";
import { ReviewWorkspace, type ReviewRequest } from "./workspace";

const reviewRequest: ReviewRequest = async (path, body) => {
  const response = await fetch(`/admin/listings/api${path}`, {
    cache: "no-store",
    ...(body === undefined
      ? {}
      : {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }),
    signal: AbortSignal.timeout(10000),
  });
  const data: unknown = await response.json();
  if (!response.ok) {
    const error = ErrorEnvelope.safeParse(data);
    throw new Error(
      error.success
        ? error.data.error.message
        : "The moderation API is unavailable. Retry shortly.",
    );
  }
  return data;
};

/** Reports link here with ?listing={id}; anything but an ID is ignored. */
export function ListingReviewSession() {
  const linked = ListingParams.safeParse({
    // Null when the page is rendered without a router, as in a test.
    id: useSearchParams()?.get("listing"),
  });
  return (
    <LocalWorkspaceSession
      destination={
        linked.success
          ? `/admin/listings?listing=${linked.data.id}`
          : "/admin/listings"
      }
    >
      <ReviewWorkspace
        request={reviewRequest}
        {...(linked.success ? { initialListing: linked.data.id } : {})}
      />
    </LocalWorkspaceSession>
  );
}
