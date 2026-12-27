"use client";

import { DealerInventoryResponse, SellerListingStatus } from "@evone/contracts";
import { Button, Card, EmptyState, SelectField } from "@evone/ui";
import Link from "next/link";
import { useState } from "react";
import { formatInrFromPaise, formatReviewDate } from "@/lib/format";
import { Pager, ResourceView } from "./resource-view";
import { useResource } from "./use-resource";

export function DealerInventory({
  dealerId,
  selling,
}: {
  dealerId: string;
  selling: boolean;
}) {
  const [cursor, setCursor] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const base = `/dealer/api/${dealerId}/inventory`;
  const query = new URLSearchParams({
    ...(status ? { status } : {}),
    ...(cursor ? { cursor } : {}),
  }).toString();
  const inventory = useResource(
    query ? `${base}?${query}` : base,
    DealerInventoryResponse,
  );
  const narrowed = Boolean(status || cursor);
  const act = (
    listingId: string,
    version: number,
    action: "ARCHIVE" | "MARK_SOLD",
  ) => {
    const question =
      action === "ARCHIVE"
        ? "Take this listing down?"
        : "Mark this vehicle sold? Open enquiries on it will close.";
    if (window.confirm(question))
      void inventory.run(`${base}/${listingId}/status`, { version, action });
  };
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <SelectField
          label="Status"
          value={status}
          onChange={(event) => {
            setStatus(event.target.value);
            setCursor(null);
          }}
        >
          <option value="">All</option>
          {SellerListingStatus.options.map((value) => (
            <option key={value} value={value}>
              {value.replaceAll("_", " ")}
            </option>
          ))}
        </SelectField>
        {selling ? (
          <Link
            href="/sell"
            className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4"
          >
            Add listing
          </Link>
        ) : null}
      </div>
      <ResourceView resource={inventory} label="Inventory">
        {({ items }) =>
          items.length === 0 ? (
            <EmptyState
              title={narrowed ? "No listings here" : "No dealer listings yet"}
              headingLevel={3}
            >
              {narrowed
                ? "Choose another status or go back to the first page."
                : selling
                  ? "Start a draft in the sell wizard and choose this dealer."
                  : "Listings for this dealer appear here."}
            </EmptyState>
          ) : (
            <ul className="flex flex-col gap-3">
              {items.map((item) => (
                <li key={item.listingId}>
                  <Card className="flex flex-col gap-3 p-5">
                    <h3 className="font-display text-lg font-semibold break-words">
                      {item.vehicle ?? "Vehicle not chosen yet"}
                    </h3>
                    <p className="text-sm text-secondary">
                      <span className="font-semibold text-ink">
                        {item.status.replaceAll("_", " ")}
                      </span>
                      {item.year ? ` · ${item.year}` : ""}
                      {item.city ? ` · ${item.city}` : ""}
                      {item.askingPricePaise
                        ? ` · ${formatInrFromPaise(item.askingPricePaise)}`
                        : ""}
                      {` · Updated ${formatReviewDate(item.updatedAt)}`}
                    </p>
                    {item.sellerActive ? null : (
                      <p className="text-sm">
                        Hidden from buyers: its creator no longer works here.
                      </p>
                    )}
                    <div className="flex flex-wrap items-center gap-2">
                      {item.mine ? (
                        <Link
                          className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4"
                          href={{
                            pathname: "/sell",
                            query: { draft: item.listingId },
                          }}
                        >
                          Open in sell wizard
                        </Link>
                      ) : null}
                      {item.status === "PUBLISHED" ? (
                        <>
                          <Button
                            disabled={inventory.busy}
                            onClick={() =>
                              act(item.listingId, item.version, "MARK_SOLD")
                            }
                          >
                            Mark sold
                          </Button>
                          <Button
                            variant="secondary"
                            disabled={inventory.busy}
                            onClick={() =>
                              act(item.listingId, item.version, "ARCHIVE")
                            }
                          >
                            Archive
                          </Button>
                        </>
                      ) : null}
                    </div>
                  </Card>
                </li>
              ))}
            </ul>
          )
        }
      </ResourceView>
      <Pager
        cursor={cursor}
        nextCursor={inventory.data?.nextCursor}
        onPage={setCursor}
      />
    </div>
  );
}
