"use client";
import { type FormEvent, useCallback, useEffect, useState } from "react";
import {
  Button,
  EmptyState,
  ErrorState,
  SelectField,
  Skeleton,
  TextAreaField,
  TextField,
} from "@evone/ui";
import {
  InspectionPartnerListResponse,
  VerificationListingFactsResponse,
  VerificationRecordListResponse,
} from "@evone/contracts";

/** GET without a body, POST with one. */
export type VerificationRequest = (
  path: string,
  body?: unknown,
) => Promise<unknown>;

type Status = "PENDING" | "APPROVED" | "REVOKED";
type Records = ReturnType<typeof VerificationRecordListResponse.parse>["data"];
type Partners = ReturnType<
  typeof InspectionPartnerListResponse.parse
>["data"]["items"];
type Facts = ReturnType<typeof VerificationListingFactsResponse.parse>["data"];

const when = (iso: string) =>
  `${new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Kolkata",
  }).format(new Date(iso))} IST`;

const field = (form: HTMLFormElement, name: string) =>
  String(new FormData(form).get(name) ?? "");

export function VerificationWorkspace({
  request,
}: {
  request: VerificationRequest;
}) {
  const [status, setStatus] = useState<Status>("PENDING");
  const [records, setRecords] = useState<Records | null>(null);
  const [partners, setPartners] = useState<Partners | null>(null);
  const [facts, setFacts] = useState<Facts | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(
    async (next: Status, cursor?: string) => {
      const [list, partnerList] = await Promise.all([
        request(
          `verifications?status=${next}${cursor ? `&cursor=${cursor}` : ""}`,
        ),
        request("inspection-partners"),
      ]);
      setRecords(VerificationRecordListResponse.parse(list).data);
      setPartners(InspectionPartnerListResponse.parse(partnerList).data.items);
    },
    [request],
  );

  const perform = useCallback(async (operation: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await operation();
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Something went wrong. Retry.",
      );
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(() => perform(() => load("PENDING")));
  }, [load, perform]);

  const change = (path: string, body: unknown, done: string) =>
    void perform(async () => {
      await request(path, body);
      setNotice(done);
      await load(status);
    });

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    void perform(async () => {
      await request("verifications", {
        reportPayload: field(form, "reportPayload"),
        reportSignature: field(form, "reportSignature").trim(),
        evidenceRef: field(form, "evidenceRef"),
      });
      form.reset();
      setStatus("PENDING");
      setNotice("Report recorded. Someone else must approve it.");
      await load("PENDING");
    });
  };

  return (
    <div className="mt-8 space-y-12">
      <div aria-live="polite">
        {busy ? (
          <p role="status" className="text-secondary">
            Working…
          </p>
        ) : null}
        {notice ? (
          <p role="status" className="rounded-card bg-mist p-4">
            {notice}
          </p>
        ) : null}
      </div>
      {error ? (
        <ErrorState
          title="That did not work"
          action={
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => void perform(() => load(status))}
            >
              Reload
            </Button>
          }
        >
          {error}
        </ErrorState>
      ) : null}

      <section aria-labelledby="records-heading" className="space-y-5">
        <h2 id="records-heading" className="font-display text-xl font-semibold">
          Records
        </h2>
        <SelectField
          label="Show"
          value={status}
          disabled={busy}
          onChange={(event) => {
            const next = event.target.value as Status;
            setStatus(next);
            setRecords(null);
            void perform(() => load(next));
          }}
        >
          <option value="PENDING">Waiting for approval</option>
          <option value="APPROVED">Approved</option>
          <option value="REVOKED">Revoked</option>
        </SelectField>
        {!records ? (
          busy ? (
            <Skeleton label="Loading records" />
          ) : null
        ) : records.items.length === 0 ? (
          <EmptyState title="No records here" headingLevel={3}>
            Submit a signed partner report below.
          </EmptyState>
        ) : (
          <ul className="divide-y divide-line border-y border-line">
            {records.items.map((record) => (
              <li key={record.id} className="space-y-3 py-5">
                <h3 className="font-semibold break-words">
                  {record.vehicle} · {record.year}
                </h3>
                <p className="text-sm break-words">
                  {record.issuer} · {record.method} · inspected{" "}
                  {record.inspectedOn} · valid until {when(record.expiresAt)}
                </p>
                <p className="text-sm break-all text-secondary">
                  Listing {record.listingSlug} · Evidence {record.evidenceRef} ·
                  Submitted by {record.createdById ?? "not recorded"}
                  {record.approverId
                    ? ` · Approved by ${record.approverId}`
                    : ""}
                  {record.revokedById
                    ? ` · Revoked by ${record.revokedById}`
                    : ""}
                </p>
                {record.status === "APPROVED" ? (
                  <p className="text-sm font-semibold">
                    {record.badgeShowing
                      ? "Badge is showing."
                      : "Badge is hidden: expired or no longer verifiable."}
                  </p>
                ) : null}
                {record.status === "PENDING" && !record.canApprove ? (
                  <p className="text-sm text-secondary">
                    You cannot approve this: you submitted it, or it can no
                    longer be verified.
                  </p>
                ) : null}
                <div className="flex flex-wrap gap-2">
                  {record.canApprove ? (
                    <Button
                      disabled={busy}
                      onClick={() =>
                        change(
                          `verifications/${record.id}/approve`,
                          {},
                          "Approved. The badge is now showing.",
                        )
                      }
                    >
                      Approve
                    </Button>
                  ) : null}
                  {record.status !== "REVOKED" ? (
                    <Button
                      variant="secondary"
                      disabled={busy}
                      onClick={() => {
                        if (window.confirm("Revoke this record permanently?"))
                          change(
                            `verifications/${record.id}/revoke`,
                            {},
                            "Revoked.",
                          );
                      }}
                    >
                      Revoke
                    </Button>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        )}
        {records?.nextCursor ? (
          <Button
            variant="secondary"
            disabled={busy}
            onClick={() =>
              void perform(() => load(status, records.nextCursor!))
            }
          >
            Next page
          </Button>
        ) : null}
      </section>

      <section
        aria-labelledby="report-heading"
        className="max-w-prose space-y-5"
      >
        <h2 id="report-heading" className="font-display text-xl font-semibold">
          Submit a signed report
        </h2>
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            const slug = field(event.currentTarget, "slug").trim();
            void perform(async () => {
              setFacts(null);
              setFacts(
                VerificationListingFactsResponse.parse(
                  await request(
                    `verification-listings/${encodeURIComponent(slug)}`,
                  ),
                ).data,
              );
            });
          }}
        >
          <TextField
            label="Listing address ending"
            hint="The part after /used-evs/. Shows what the partner must sign."
            name="slug"
            required
            maxLength={160}
          />
          <Button type="submit" variant="secondary" disabled={busy}>
            Look up listing
          </Button>
        </form>
        {facts ? (
          <dl className="space-y-2 rounded-card bg-mist p-4 text-sm break-all">
            {Object.entries(facts).map(([term, value]) => (
              <div key={term}>
                <dt className="font-semibold">{term}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        ) : null}
        <form className="space-y-4" onSubmit={submit}>
          <TextAreaField
            label="Signed report"
            hint="Paste exactly as received. Any change breaks the signature."
            name="reportPayload"
            required
            rows={6}
            maxLength={4096}
          />
          <TextAreaField
            label="Report signature (base64)"
            name="reportSignature"
            required
            rows={2}
            maxLength={512}
          />
          <TextField
            label="Where the original is filed"
            hint="Private reference. Never shown to buyers."
            name="evidenceRef"
            required
            maxLength={512}
          />
          <Button type="submit" disabled={busy}>
            Submit for approval
          </Button>
        </form>
      </section>

      <section
        aria-labelledby="partners-heading"
        className="max-w-prose space-y-5"
      >
        <h2
          id="partners-heading"
          className="font-display text-xl font-semibold"
        >
          Inspection partners
        </h2>
        {!partners ? (
          busy ? (
            <Skeleton label="Loading partners" />
          ) : null
        ) : partners.length === 0 ? (
          <EmptyState title="No partners registered" headingLevel={3}>
            No badge can appear until a partner is registered and activated.
          </EmptyState>
        ) : (
          <ul className="divide-y divide-line border-y border-line">
            {partners.map((partner) => (
              <li key={partner.id} className="space-y-2 py-4">
                <h3 className="font-semibold break-words">{partner.name}</h3>
                <p className="text-sm break-all text-secondary">
                  {partner.status === "PENDING"
                    ? "Waiting for a second admin"
                    : partner.status === "ACTIVE"
                      ? "Active"
                      : "Suspended"}
                  {" · "}Key {partner.publicKey}
                </p>
                <p className="text-sm break-all">Partner ID {partner.id}</p>
                <div className="flex flex-wrap gap-2">
                  {partner.canActivate ? (
                    <Button
                      disabled={busy}
                      onClick={() =>
                        change(
                          `inspection-partners/${partner.id}/status`,
                          { status: "ACTIVE" },
                          "Partner activated.",
                        )
                      }
                    >
                      Activate {partner.name}
                    </Button>
                  ) : null}
                  {partner.status === "ACTIVE" ? (
                    <Button
                      variant="secondary"
                      disabled={busy}
                      onClick={() => {
                        if (
                          window.confirm(
                            "Suspend this partner and hide all its badges?",
                          )
                        )
                          change(
                            `inspection-partners/${partner.id}/status`,
                            { status: "SUSPENDED" },
                            "Partner suspended.",
                          );
                      }}
                    >
                      Suspend {partner.name}
                    </Button>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        )}
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            const form = event.currentTarget;
            void perform(async () => {
              await request("inspection-partners", {
                name: field(form, "name"),
                publicKey: field(form, "publicKey"),
              });
              form.reset();
              setNotice("Registered. A second admin must activate it.");
              await load(status);
            });
          }}
        >
          <h3 className="font-semibold">Register a partner (admin only)</h3>
          <TextField
            label="Partner name"
            name="name"
            required
            maxLength={160}
          />
          <TextAreaField
            label="Ed25519 public key"
            hint="Base64 DER, as provided by the partner."
            name="publicKey"
            required
            rows={2}
            maxLength={512}
          />
          <Button type="submit" variant="secondary" disabled={busy}>
            Register partner
          </Button>
        </form>
      </section>
    </div>
  );
}
