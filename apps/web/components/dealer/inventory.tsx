"use client";

import { DealerInventoryResponse } from "@evone/contracts";
import { Button, Card, EmptyState } from "@evone/ui";
import Link from "next/link";
import { useState } from "react";
import { formatInrFromPaise, formatReviewDate } from "@/lib/format";
import { ResourceView } from "./resource-view";
import { useResource } from "./use-resource";

export function DealerInventory({ dealerId }: { dealerId: string }) {
  const [cursor, setCursor] = useState<string | null>(null);
  const base = `/dealer/api/${dealerId}/inventory`;
  const inventory = useResource(
    cursor ? `${base}?cursor=${cursor}` : base,
    DealerInventoryResponse,
  );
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
    <ResourceView resource={inventory} label="Inventory">
      {({ items, nextCursor }) =>
        items.length === 0 ? (
          <EmptyState title="No dealer listings yet" headingLevel={3}>
            Start a draft in the sell wizard and choose this dealer.
          </EmptyState>
        ) : (
          <>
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
            <div className="flex flex-wrap gap-2">
              {cursor ? (
                <Button variant="secondary" onClick={() => setCursor(null)}>
                  First page
                </Button>
              ) : null}
              {nextCursor ? (
                <Button
                  variant="secondary"
                  onClick={() => setCursor(nextCursor)}
                >
                  Next page
                </Button>
              ) : null}
            </div>
          </>
        )
      }
    </ResourceView>
  );
}
