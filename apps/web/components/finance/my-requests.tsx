"use client";

import { FinanceLeadListResponse, type FinanceLead } from "@evone/contracts";
import { Button, Card, ErrorState } from "@evone/ui";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { privateRequest } from "@/components/leads/request";
import { formatDayInIndia } from "@/lib/format";

const API = "/account/api/finance-leads";

const states = {
  QUEUED: "Waiting to be sent",
  SENT: "Sent to the partner",
  FAILED: "Could not be sent",
  CANCELLED: "Stopped before sending",
} as const;

const fetchLeads = async (path: string, method: "GET" | "POST") =>
  FinanceLeadListResponse.parse(await privateRequest(`${API}${path}`, method))
    .data;

/** Renders nothing until the person has made a request. */
export function FinanceRequests() {
  const [leads, setLeads] = useState<FinanceLead[]>([]);
  const [asking, setAsking] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const [version, setVersion] = useState(0);
  const [notice, setNotice] = useState("");
  /** Element to focus once the next render has put it back on the page. */
  const focusTarget = useRef("");

  // Layout effect: focus moves in the same commit that shows the result.
  useLayoutEffect(() => {
    if (!focusTarget.current) return;
    document.getElementById(focusTarget.current)?.focus();
    focusTarget.current = "";
  });

  useEffect(() => {
    let active = true;
    fetchLeads("", "GET")
      .then((rows) => {
        if (active) setLeads(rows);
      })
      .catch(() => {
        if (active)
          setError("Your finance and insurance requests could not load.");
      });
    return () => {
      active = false;
    };
  }, [version]);

  async function withdraw(id: string, partnerName: string) {
    setBusy(true);
    setError("");
    try {
      setLeads(await fetchLeads(`/consents/${id}/withdraw`, "POST"));
      setAsking(null);
      setNotice(`Consent for ${partnerName} withdrawn.`);
      focusTarget.current = `request-${id}`;
    } catch {
      focusTarget.current = `confirm-${id}`;
      setError("Your consent was not withdrawn. Try again.");
    } finally {
      setBusy(false);
    }
  }

  if (!leads.length)
    return error ? (
      <ErrorState
        title="Requests are unavailable"
        action={
          <Button
            onClick={() => {
              setError("");
              setVersion((current) => current + 1);
            }}
          >
            Try again
          </Button>
        }
      >
        {error}
      </ErrorState>
    ) : null;
  return (
    <section className="flex flex-col gap-4">
      <h2 className="font-display text-xl font-semibold">
        Finance and insurance requests
      </h2>
      <ul className="flex flex-col gap-4">
        {leads.flatMap((lead) =>
          lead.consents.map((consent) => (
            <li key={consent.id}>
              <Card className="flex flex-col gap-3 p-5">
                <h3
                  id={`request-${consent.id}`}
                  tabIndex={-1}
                  className="font-display text-lg font-semibold break-words"
                >
                  {lead.purpose === "LOAN" ? "Loan" : "Insurance"} request to{" "}
                  {consent.partnerName}
                </h3>
                <p className="text-sm text-secondary">
                  You agreed on {formatDayInIndia(consent.consentedAt)} (terms{" "}
                  {consent.consentVersion}).
                </p>
                {consent.consentText ? (
                  <blockquote className="border-l-2 pl-3 text-sm break-words">
                    {consent.consentText}
                  </blockquote>
                ) : (
                  <p className="text-sm text-secondary">
                    The exact wording you agreed to was not stored.
                  </p>
                )}
                <p className="text-sm font-semibold">
                  {states[consent.status]}
                  {consent.withdrawnAt
                    ? `. Consent withdrawn ${formatDayInIndia(consent.withdrawnAt)}`
                    : ""}
                </p>
                {consent.withdrawnAt ? null : asking === consent.id ? (
                  <div className="flex flex-col gap-3">
                    <p>
                      Withdraw consent for {consent.partnerName}? Anything not
                      yet sent is stopped. Details already sent cannot be taken
                      back.
                    </p>
                    <div className="flex flex-wrap gap-3">
                      <Button
                        id={`confirm-${consent.id}`}
                        autoFocus
                        disabled={busy}
                        onClick={() =>
                          void withdraw(consent.id, consent.partnerName)
                        }
                      >
                        Withdraw
                      </Button>
                      <Button
                        variant="ghost"
                        disabled={busy}
                        onClick={() => {
                          focusTarget.current = `ask-${consent.id}`;
                          setAsking(null);
                        }}
                      >
                        Keep as it is
                      </Button>
                    </div>
                  </div>
                ) : (
                  <Button
                    id={`ask-${consent.id}`}
                    variant="secondary"
                    className="self-start"
                    onClick={() => {
                      setNotice("");
                      setAsking(consent.id);
                    }}
                  >
                    Withdraw consent
                  </Button>
                )}
              </Card>
            </li>
          )),
        )}
      </ul>
      <p role="status">{notice}</p>
      {error ? (
        <p role="alert" className="text-danger">
          {error}
        </p>
      ) : null}
    </section>
  );
}
