import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ListingReportSession } from "@/components/listing-reports/admin-session";
import { listingReviewEnabled } from "@/lib/listing-review/config";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Listing reports",
  robots: { index: false, follow: false },
};

export default function ListingReportsPage() {
  if (!listingReviewEnabled()) notFound();
  return (
    <main
      id="main"
      tabIndex={-1}
      className="mx-auto w-full max-w-content flex-1 scroll-mt-24 px-4 py-10 sm:px-8 sm:py-14"
    >
      <h1 className="font-display text-3xl font-semibold">Listing reports</h1>
      <p className="mt-4 max-w-prose text-secondary">
        Problems people reported about published listings. Closing a report does
        not change or hide the listing.
      </p>
      <div className="mt-8">
        <ListingReportSession />
      </div>
    </main>
  );
}
