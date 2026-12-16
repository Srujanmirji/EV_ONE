"use client";

import { ErrorEnvelope } from "@evone/contracts";
import { LocalWorkspaceSession } from "@/components/auth-spike/workspace-session";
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

export function ListingReviewSession() {
  return (
    <LocalWorkspaceSession destination="/admin/listings">
      <ReviewWorkspace request={reviewRequest} />
    </LocalWorkspaceSession>
  );
}
