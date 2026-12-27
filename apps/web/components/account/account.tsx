"use client";

import {
  AccountExportResponse,
  ConsentListResponse,
  ConsentResponse,
  DeletionRequestResponse,
  type ConsentRecord,
  type DeletionRequest,
} from "@evone/contracts";
import { Button, Card, EmptyState, ErrorState, Skeleton } from "@evone/ui";
import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { LocalWorkspaceSession } from "@/components/auth/workspace-session";
import { FinanceRequests } from "@/components/finance/my-requests";
import { privateRequest } from "@/components/leads/request";
import { formatDayInIndia } from "@/lib/format";

const API = "/account/api";
const heading = "font-display text-xl font-semibold";

type AccountLink = {
  href: "/saved" | "/seller/enquiries" | "/sell" | "/cart" | "/orders";
  label: string;
};

function useLoad<T>(load: () => Promise<T>) {
  const [data, setData] = useState<{ value: T } | null>(null);
  const [failed, setFailed] = useState(false);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let active = true;
    load().then(
      (value) => {
        if (!active) return;
        setData({ value });
        setFailed(false);
      },
      () => {
        if (active) setFailed(true);
      },
    );
    return () => {
      active = false;
    };
  }, [load, version]);
  return {
    data,
    failed,
    replace: (value: T) => setData({ value }),
    retry: () => {
      setFailed(false);
      setData(null);
      setVersion((current) => current + 1);
    },
  };
}

/** A button that needs a second press, so nothing changes by accident. */
function Confirm({
  label,
  question,
  confirmLabel,
  busy,
  onConfirm,
}: {
  label: string;
  question: string;
  confirmLabel: string;
  busy: boolean;
  onConfirm: () => void;
}) {
  const [asking, setAsking] = useState(false);
  if (!asking)
    return (
      <Button
        variant="secondary"
        className="self-start"
        disabled={busy}
        onClick={() => setAsking(true)}
      >
        {label}
      </Button>
    );
  return (
    <div
      ref={(node) => node?.focus()}
      tabIndex={-1}
      role="group"
      aria-label={question}
      className="flex flex-col gap-3"
    >
      <p>{question}</p>
      <div className="flex flex-wrap gap-3">
        <Button disabled={busy} onClick={onConfirm}>
          {confirmLabel}
        </Button>
        <Button
          variant="ghost"
          disabled={busy}
          onClick={() => setAsking(false)}
        >
          Keep as it is
        </Button>
      </div>
    </div>
  );
}

function Section({
  title,
  intro,
  children,
}: {
  title: string;
  intro: string;
  children: ReactNode;
}) {
  return (
    <section className="flex flex-col gap-4">
      <div>
        <h2 className={heading}>{title}</h2>
        <p className="mt-1 text-secondary">{intro}</p>
      </div>
      {children}
    </section>
  );
}

const loadConsents = async () =>
  ConsentListResponse.parse(await privateRequest(`${API}/consents`)).data;

function consentState(row: ConsentRecord) {
  if (row.withdrawnAt) return `Withdrawn ${formatDayInIndia(row.withdrawnAt)}`;
  return row.status === "CLOSED" ? "Enquiry closed" : "Enquiry open";
}

function Consents() {
  const { data, failed, replace, retry } = useLoad(loadConsents);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");

  async function withdraw(id: string) {
    setBusy(id);
    setError("");
    try {
      const updated = ConsentResponse.parse(
        await privateRequest(`${API}/consents/${id}/withdraw`, "POST"),
      ).data;
      replace(data!.value.map((row) => (row.id === id ? updated : row)));
    } catch {
      setError("Your consent was not withdrawn. Try again.");
    } finally {
      setBusy(null);
    }
  }

  if (failed)
    return (
      <ErrorState
        title="Your enquiries are unavailable"
        action={<Button onClick={retry}>Try again</Button>}
      >
        Check your connection and try again.
      </ErrorState>
    );
  if (!data) return <Skeleton label="Loading your enquiries" />;
  if (!data.value.length)
    return (
      <EmptyState title="No enquiries sent">
        When you contact a seller, the consent you gave is listed here.
      </EmptyState>
    );
  return (
    <>
      <ul className="flex flex-col gap-4">
        {data.value.map((row) => (
          <li key={row.id}>
            <Card className="flex flex-col gap-3 p-5">
              <h3 className="font-display text-lg font-semibold break-words">
                {row.vehicle}
              </h3>
              <p className="text-sm text-secondary">
                You agreed on {formatDayInIndia(row.consentedAt)} to share your
                message and contact details with this seller (terms{" "}
                {row.consentVersion}).
              </p>
              <p className="text-sm font-semibold">{consentState(row)}</p>
              {row.withdrawnAt ? null : (
                <Confirm
                  label="Withdraw consent"
                  question={`Withdraw consent for your ${row.vehicle} enquiry? It closes and your contact details leave the seller's view. Details they already noted cannot be taken back.`}
                  confirmLabel="Withdraw"
                  busy={busy === row.id}
                  onConfirm={() => void withdraw(row.id)}
                />
              )}
            </Card>
          </li>
        ))}
      </ul>
      {error ? (
        <p role="alert" className="text-danger">
          {error}
        </p>
      ) : null}
    </>
  );
}

function Export() {
  const [state, setState] = useState<"idle" | "busy" | "done" | "error">(
    "idle",
  );

  async function download() {
    setState("busy");
    try {
      const { data } = AccountExportResponse.parse(
        await privateRequest(`${API}/export`),
      );
      const url = URL.createObjectURL(
        new Blob([JSON.stringify(data, null, 2)], {
          type: "application/json",
        }),
      );
      const link = document.createElement("a");
      link.href = url;
      link.download = "evone-my-data.json";
      link.click();
      URL.revokeObjectURL(url);
      setState("done");
    } catch {
      setState("error");
    }
  }

  return (
    <div className="flex flex-col items-start gap-2">
      <Button
        variant="secondary"
        loading={state === "busy"}
        loadingLabel="Preparing…"
        onClick={() => void download()}
      >
        Download your data
      </Button>
      <div aria-live="polite" className="text-sm">
        {state === "done" ? (
          <p>Your file was prepared. It holds personal data: keep it safe.</p>
        ) : state === "error" ? (
          <p className="text-danger">The file was not prepared. Try again.</p>
        ) : null}
      </div>
    </div>
  );
}

const loadDeletion = async () =>
  DeletionRequestResponse.parse(await privateRequest(`${API}/delete-request`))
    .data;

function Deletion() {
  const { data, failed, replace, retry } = useLoad(loadDeletion);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function send(method: "POST" | "DELETE") {
    setBusy(true);
    setError("");
    try {
      replace(
        DeletionRequestResponse.parse(
          await privateRequest(`${API}/delete-request`, method),
        ).data,
      );
    } catch {
      setError("That did not work. Try again.");
    } finally {
      setBusy(false);
    }
  }

  if (failed)
    return (
      <ErrorState
        title="Deletion requests are unavailable"
        action={<Button onClick={retry}>Try again</Button>}
      >
        Check your connection and try again.
      </ErrorState>
    );
  if (!data) return <Skeleton label="Loading your deletion request" />;
  const request: DeletionRequest | null = data.value;
  return (
    <div className="flex flex-col gap-3">
      {request?.status === "PENDING" || request?.status === "IN_PROGRESS" ? (
        <>
          <p role="status">
            Deletion requested on {formatDayInIndia(request.requestedAt)}. It is{" "}
            {request.status === "PENDING"
              ? "waiting for a person to review it"
              : "being reviewed"}
            , and nothing has been deleted.
          </p>
          <Button
            variant="secondary"
            className="self-start"
            disabled={busy}
            onClick={() => void send("DELETE")}
          >
            Cancel request
          </Button>
        </>
      ) : (
        <>
          {request ? (
            <p role="status">
              Your last request, from {formatDayInIndia(request.requestedAt)},
              was {request.status.toLowerCase()}.
            </p>
          ) : null}
          <Confirm
            label="Request account deletion"
            question="Ask for your account to be deleted? Your account keeps working until the request is reviewed."
            confirmLabel="Send request"
            busy={busy}
            onConfirm={() => void send("POST")}
          />
        </>
      )}
      {error ? (
        <p role="alert" className="text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export function AccountSettings({ links }: { links: readonly AccountLink[] }) {
  return (
    <div className="flex flex-col gap-10">
      {links.length ? (
        <nav aria-label="Your pages">
          <ul className="flex flex-col divide-y divide-line border-y border-line">
            {links.map((link) => (
              <li key={link.href}>
                <Link
                  href={link.href}
                  className="flex min-h-12 items-center font-semibold underline-offset-4 hover:underline"
                >
                  {link.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      ) : null}
      <Section
        title="Enquiries and consent"
        intro="Every time you agreed to share your details with a seller."
      >
        <Consents />
      </Section>
      <FinanceRequests />
      <Section
        title="Your data"
        intro="A JSON file of what EVONE holds about you."
      >
        <Export />
      </Section>
      <Section
        title="Delete your account"
        intro="Some records may have to be kept by law. How long is not decided yet and needs legal advice."
      >
        <Deletion />
      </Section>
    </div>
  );
}

export function AccountSession({ links }: { links: readonly AccountLink[] }) {
  return (
    <LocalWorkspaceSession destination="/account">
      <AccountSettings links={links} />
    </LocalWorkspaceSession>
  );
}
