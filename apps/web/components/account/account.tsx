"use client";

import {
  AccountExportResponse,
  BuyerEnquiryListResponse,
  ConsentListResponse,
  ConsentResponse,
  DeletionRequestResponse,
  MyProfileResponse,
  MyProfileUpdateRequest,
  type ConsentRecord,
  type DeletionRequest,
  type Enquiry,
} from "@evone/contracts";
import {
  Button,
  buttonClasses,
  Card,
  EmptyState,
  ErrorState,
  Skeleton,
  TextField,
} from "@evone/ui";
import Link from "next/link";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
  type MouseEvent,
  type ReactNode,
} from "react";
import { LocalWorkspaceSession } from "@/components/auth/workspace-session";
import { FinanceRequests } from "@/components/finance/my-requests";
import { privateRequest, RequestError } from "@/components/leads/request";
import { formatDayInIndia } from "@/lib/format";
import { usedEvDetailHref } from "@/lib/used-evs";

const API = "/account/api";
const heading = "font-display text-xl font-semibold";

type AccountLink = {
  href:
    "/saved" | "/seller/enquiries" | "/sell" | "/cart" | "/orders" | "/dealer";
  label: string;
};

/** A rate limit says how to recover, so show the API's own words. */
const failureText = (cause: unknown, fallback: string) =>
  cause instanceof RequestError && cause.status === 429
    ? cause.message
    : fallback;

/** After a change, keeps keyboard users here: the button they used may be gone. */
function useKeptFocus(busy: boolean) {
  const region = useRef<HTMLDivElement>(null);
  const acted = useRef(false);
  // Layout effect: focus moves in the same commit that shows the result.
  useLayoutEffect(() => {
    if (busy) acted.current = true;
    else if (acted.current && document.activeElement === document.body)
      region.current?.focus();
  }, [busy]);
  return region;
}

/** Stays mounted so that a new message is announced. */
function Notice({ children }: { children: string }) {
  return (
    <p role="status" className="text-sm font-semibold empty:sr-only">
      {children}
    </p>
  );
}

// Module level: an inline ref callback would take focus again on every render.
const focusOnMount = (node: HTMLDivElement | null) => node?.focus();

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
    retry: (event: MouseEvent) => {
      // The button goes away while loading: move focus to the section heading.
      event.currentTarget.closest("section")?.querySelector("h2")?.focus();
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
  // null until first asked, so only "Keep as it is" hands focus back.
  const [asking, setAsking] = useState<boolean | null>(null);
  if (!asking)
    return (
      <Button
        variant="secondary"
        className="self-start"
        autoFocus={asking === false}
        disabled={busy}
        onClick={() => setAsking(true)}
      >
        {label}
      </Button>
    );
  return (
    <div
      ref={focusOnMount}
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
        <h2 tabIndex={-1} className={`scroll-mt-24 ${heading}`}>
          {title}
        </h2>
        <p className="mt-1 text-secondary">{intro}</p>
      </div>
      {children}
    </section>
  );
}

const loadProfile = async () =>
  MyProfileResponse.parse(await privateRequest(`${API}/profile`)).data;

function Profile() {
  const { data, failed, replace, retry } = useLoad(loadProfile);
  const [typed, setTyped] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState<string>();
  if (failed)
    return (
      <ErrorState
        title="Your name could not be loaded"
        action={<Button onClick={retry}>Try again</Button>}
      />
    );
  if (!data) return <Skeleton label="Loading your name" />;
  const value = typed ?? data.value.displayName ?? "";
  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const body = MyProfileUpdateRequest.safeParse({ displayName: value });
    setNotice("");
    if (!body.success) return setError(body.error.issues[0]?.message);
    setError(undefined);
    setBusy(true);
    try {
      const saved = MyProfileResponse.parse(
        await privateRequest(`${API}/profile`, "PATCH", body.data),
      ).data;
      replace(saved);
      // Only what was submitted: the field stays editable while saving.
      setTyped((current) => (current === value ? null : current));
      setNotice(saved.displayName ? "Name saved." : "Name removed.");
    } catch (cause) {
      setError(failureText(cause, "Your name was not saved. Try again."));
    } finally {
      setBusy(false);
    }
  }
  return (
    <form noValidate onSubmit={save} className="flex flex-col gap-3">
      <TextField
        label="Display name"
        hint="Leave it empty to remove it."
        autoComplete="nickname"
        maxLength={80}
        value={value}
        error={error}
        onChange={(event) => setTyped(event.target.value)}
      />
      {/* Not disabled while saving, so keyboard focus stays on it. */}
      <Button type="submit" className="self-start" aria-disabled={busy}>
        {busy ? "Saving…" : "Save name"}
      </Button>
      <Notice>{notice}</Notice>
    </form>
  );
}

const loadSent = async () =>
  BuyerEnquiryListResponse.parse(await privateRequest(`${API}/enquiries`)).data;

const sentState: Record<Enquiry["status"], string> = {
  NEW: "Sent",
  NOTIFIED: "Sent",
  ACKNOWLEDGED: "Seller has seen it",
  CLOSED: "Closed",
  // The API answers CLOSED for these: a buyer is never told which it was.
  SPAM: "Closed",
  BLOCKED: "Closed",
};

function SentEnquiries({ load }: { load: typeof loadSent }) {
  const { data, failed, retry } = useLoad(load);
  if (failed)
    return (
      <ErrorState
        title="Your sent enquiries are unavailable"
        headingLevel={3}
        action={<Button onClick={retry}>Try again</Button>}
      >
        Check your connection and try again.
      </ErrorState>
    );
  if (!data) return <Skeleton label="Loading your sent enquiries" />;
  if (!data.value.length)
    return (
      <EmptyState
        title="No messages sent yet"
        headingLevel={3}
        action={
          <Link href="/used-evs" className={buttonClasses("secondary")}>
            Browse used EVs
          </Link>
        }
      >
        Messages you send from a used EV listing are shown here.
      </EmptyState>
    );
  return (
    <ul className="flex flex-col gap-4">
      {data.value.map((row) => (
        <li key={row.id}>
          <Card className="flex flex-col gap-3 p-5">
            <h3
              id={`sent-${row.id}`}
              className="font-display text-lg font-semibold"
            >
              Enquiry of {formatDayInIndia(row.createdAt)}
            </h3>
            <p className="text-sm font-semibold">{sentState[row.status]}</p>
            <p className="max-w-prose break-words whitespace-pre-line">
              {row.message}
            </p>
            {row.listingSlug ? (
              <Link
                href={usedEvDetailHref(row.listingSlug)}
                aria-describedby={`sent-${row.id}`}
                className="inline-flex min-h-11 items-center self-start font-semibold underline underline-offset-4"
              >
                View listing
              </Link>
            ) : (
              <p className="text-sm text-secondary">
                This listing is not public right now.
              </p>
            )}
          </Card>
        </li>
      ))}
    </ul>
  );
}

const loadConsents = async () =>
  ConsentListResponse.parse(await privateRequest(`${API}/consents`)).data;

function consentState(row: ConsentRecord) {
  if (row.withdrawnAt) return `Withdrawn ${formatDayInIndia(row.withdrawnAt)}`;
  return row.status === "CLOSED" ? "Enquiry closed" : "Enquiry open";
}

function Consents({
  sentShown,
  onWithdrawn,
}: {
  sentShown: boolean;
  onWithdrawn: () => void;
}) {
  const { data, failed, replace, retry } = useLoad(loadConsents);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const region = useKeptFocus(busy !== null);

  async function withdraw(id: string) {
    setBusy(id);
    setError("");
    setNotice("");
    try {
      const updated = ConsentResponse.parse(
        await privateRequest(`${API}/consents/${id}/withdraw`, "POST"),
      ).data;
      replace(data!.value.map((row) => (row.id === id ? updated : row)));
      setNotice(`Consent for your ${updated.vehicle} enquiry was withdrawn.`);
      onWithdrawn();
    } catch (cause) {
      setError(
        failureText(cause, "Your consent was not withdrawn. Try again."),
      );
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
      <EmptyState
        title="No enquiries sent"
        action={
          // The list of sent enquiries above already offers this link.
          sentShown ? undefined : (
            <Link href="/used-evs" className={buttonClasses("secondary")}>
              Browse used EVs
            </Link>
          )
        }
      >
        When you contact a seller, the consent you gave is listed here.
      </EmptyState>
    );
  return (
    <div ref={region} tabIndex={-1} className="flex flex-col gap-4">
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
                  busy={busy !== null}
                  onConfirm={() => void withdraw(row.id)}
                />
              )}
            </Card>
          </li>
        ))}
      </ul>
      <Notice>{notice}</Notice>
      {error ? (
        <p role="alert" className="text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function Export() {
  const [state, setState] = useState<"idle" | "busy" | "done" | "error">(
    "idle",
  );
  const [error, setError] = useState("");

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
    } catch (cause) {
      setError(failureText(cause, "The file was not prepared. Try again."));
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
          <p className="text-danger">{error}</p>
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
  const [notice, setNotice] = useState("");
  const region = useKeptFocus(busy);

  async function send(method: "POST" | "DELETE") {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      replace(
        DeletionRequestResponse.parse(
          await privateRequest(`${API}/delete-request`, method),
        ).data,
      );
      setNotice(
        method === "POST"
          ? "Your deletion request was sent."
          : "Your deletion request was cancelled.",
      );
    } catch (cause) {
      setError(failureText(cause, "That did not work. Try again."));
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
    <div ref={region} tabIndex={-1} className="flex flex-col gap-3">
      <Notice>{notice}</Notice>
      {request?.status === "PENDING" || request?.status === "IN_PROGRESS" ? (
        <>
          <p>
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
            <p>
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

type AccountProps = {
  links: readonly AccountLink[];
  showEnquiries?: boolean;
};

export function AccountSettings({
  links,
  showEnquiries = false,
}: AccountProps) {
  // Withdrawing consent closes an enquiry. A new loader reads the sent list
  // again while the old rows stay on screen, so the page does not jump.
  const [sentLoad, setSentLoad] = useState(() => loadSent);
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
        title="Your name"
        intro="Optional. Sellers and other people are not shown it."
      >
        <Profile />
      </Section>
      {showEnquiries ? (
        <Section
          title="Enquiries you sent"
          intro="Your most recent messages to sellers (up to 50), and where each one stands."
        >
          <SentEnquiries load={sentLoad} />
        </Section>
      ) : null}
      <Section
        title="Enquiries and consent"
        intro="Every time you agreed to share your details with a seller."
      >
        <Consents
          sentShown={showEnquiries}
          onWithdrawn={() => setSentLoad(() => () => loadSent())}
        />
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

export function AccountSession(props: AccountProps) {
  return (
    <LocalWorkspaceSession destination="/account">
      <AccountSettings {...props} />
    </LocalWorkspaceSession>
  );
}
