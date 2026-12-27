import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ListingReviewSession } from "@/components/listing-review/session";
import { listingReviewEnabled } from "@/lib/listing-review/config";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Listing review",
  robots: { index: false, follow: false },
};

export default function ListingReviewPage() {
  if (!listingReviewEnabled()) notFound();
  return (
    <main
      id="main"
      tabIndex={-1}
      className="mx-auto w-full max-w-content flex-1 scroll-mt-24 px-4 py-10 sm:px-8 sm:py-14"
    >
      <h1 className="font-display text-3xl font-semibold">Listing review</h1>
      <p className="mt-4 max-w-prose text-secondary">
        Moderation queue. A listing becomes visible only after someone other
        than its seller approves it, and staff can take a published one down.
      </p>
      <Link
        href="/admin/listing-reports"
        className="mt-2 inline-flex min-h-11 items-center underline underline-offset-4"
      >
        Problems people reported about listings
      </Link>
      <div className="mt-8">
        <ListingReviewSession />
      </div>
    </main>
  );
}
