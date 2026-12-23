"use client";

import { DealerEnquiryListResponse } from "@evone/contracts";
import { Button, Card, EmptyState } from "@evone/ui";
import { formatReviewDate } from "@/lib/format";
import { ResourceView } from "./resource-view";
import { useResource } from "./use-resource";

export function DealerLeads({ dealerId }: { dealerId: string }) {
  const base = `/dealer/api/${dealerId}/enquiries`;
  const leads = useResource(base, DealerEnquiryListResponse);
  const act = (id: string, action: "ACKNOWLEDGE" | "CLOSE") =>
    void leads.run(`${base}/${id}/status`, { action });
  return (
    <ResourceView resource={leads} label="Leads">
      {(rows) =>
        rows.length === 0 ? (
          <EmptyState title="No enquiries yet" headingLevel={3}>
            Buyer enquiries on this dealer&apos;s listings appear here.
          </EmptyState>
        ) : (
          <ul className="flex flex-col gap-3">
            {rows.map((lead) => (
              <li key={lead.id}>
                <Card className="flex flex-col gap-3 p-5">
                  <h3 className="font-display text-lg font-semibold break-words">
                    {lead.vehicle}
                  </h3>
                  <p className="text-sm text-secondary">
                    <span className="font-semibold text-ink">
                      {lead.status === "CLOSED"
                        ? "Closed"
                        : lead.status === "ACKNOWLEDGED"
                          ? "In progress"
                          : "New"}
                    </span>{" "}
                    · {formatReviewDate(lead.createdAt)}
                  </p>
                  <p className="max-w-prose break-words whitespace-pre-line">
                    {lead.message}
                  </p>
                  {lead.email ? (
                    <a
                      href={`mailto:${lead.email}`}
                      className="inline-flex min-h-11 items-center self-start font-semibold break-all underline underline-offset-4"
                    >
                      Email {lead.email}
                    </a>
                  ) : null}
                  {lead.phone ? (
                    <a
                      href={`tel:+91${lead.phone}`}
                      className="inline-flex min-h-11 items-center self-start font-semibold underline underline-offset-4"
                    >
                      Call {lead.phone}
                    </a>
                  ) : null}
                  {lead.status !== "CLOSED" ? (
                    <div className="flex flex-wrap gap-2">
                      {lead.status !== "ACKNOWLEDGED" ? (
                        <Button
                          disabled={leads.busy}
                          onClick={() => act(lead.id, "ACKNOWLEDGE")}
                        >
                          Mark in progress
                        </Button>
                      ) : null}
                      <Button
                        variant="secondary"
                        disabled={leads.busy}
                        onClick={() => act(lead.id, "CLOSE")}
                      >
                        Close
                      </Button>
                    </div>
                  ) : null}
                </Card>
              </li>
            ))}
          </ul>
        )
      }
    </ResourceView>
  );
}
