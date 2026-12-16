import type { PublicListingSummary } from "@evone/contracts";
import { buttonClasses, EmptyState } from "@evone/ui";
import Link from "next/link";
import { ListingCard } from "@/components/used-evs/listing-card";

export function ProfileListings({
  listings,
}: {
  listings: PublicListingSummary[];
}) {
  if (!listings.length)
    return (
      <EmptyState
        title="No vehicles listed right now"
        action={
          <Link href="/used-evs" className={buttonClasses("primary")}>
            Browse used EVs
          </Link>
        }
      >
        Vehicles appear here once they pass review.
      </EmptyState>
    );
  return (
    <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
      {listings.map((listing) => (
        <li key={listing.id}>
          <ListingCard listing={listing} heading="h3" />
        </li>
      ))}
    </ul>
  );
}
