"use client";

import { EnquiryCreateRequest, ErrorEnvelope } from "@evone/contracts";
import { Button, buttonClasses, Checkbox, TextAreaField } from "@evone/ui";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
} from "react";
import { loginHref, parseDestination } from "@/lib/auth/destination";

type State =
  | { kind: "editing"; error?: string; signIn?: boolean }
  | { kind: "sending" }
  | { kind: "sent" };

const messages = {
  message: "Write a message of at least 10 characters.",
  consent: "Tick the box so the seller can contact you.",
};
type Errors = Partial<Record<keyof typeof messages, string>>;

// Only the message is kept, so it survives sign-in. Never consent or email.
// Storage can be blocked; the form then works without keeping a draft.
function readDraft(key: string) {
  try {
    return sessionStorage.getItem(key) ?? "";
  } catch {
    return "";
  }
}
function writeDraft(key: string, message: string) {
  try {
    if (message) sessionStorage.setItem(key, message);
    else sessionStorage.removeItem(key);
  } catch {}
}
const noSubscription = () => () => {};

export function EnquiryForm({ listingId }: { listingId: string }) {
  const draftKey = `evone:enquiry:${listingId}`;
  // Empty on the server, so the stored draft appears without a hydration clash.
  const draft = useSyncExternalStore(
    noSubscription,
    () => readDraft(draftKey),
    () => "",
  );
  const [typed, setTyped] = useState<string | null>(null);
  const message = typed ?? draft;
  const returnPath = parseDestination(usePathname());
  const [consent, setConsent] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [state, setState] = useState<State>({ kind: "editing" });
  const form = useRef<HTMLFormElement>(null);
  const confirmation = useRef<HTMLDivElement>(null);

  useEffect(() => {
    form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [errors]);
  // Sending disables the form, which drops focus. Layout effect: focus moves
  // in the same commit that shows the result.
  useLayoutEffect(() => {
    if (state.kind === "sent") confirmation.current?.focus();
    if (state.kind === "editing" && (state.error || state.signIn))
      form.current
        ?.querySelector<HTMLElement>('button[type="submit"]')
        ?.focus();
  }, [state]);

  async function send(event: FormEvent) {
    event.preventDefault();
    const parsed = EnquiryCreateRequest.safeParse({ message, consent });
    if (!parsed.success) {
      setErrors(
        Object.fromEntries(
          parsed.error.issues.map((issue) => {
            const field = issue.path[0] as keyof typeof messages;
            return [field, messages[field]];
          }),
        ),
      );
      return;
    }
    setErrors({});
    setState({ kind: "sending" });
    try {
      const response = await fetch(`/enquiries/api/${listingId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.data),
        cache: "no-store",
        signal: AbortSignal.timeout(10000),
      });
      if (response.ok) {
        writeDraft(draftKey, "");
        return setState({ kind: "sent" });
      }
      if (response.status === 401)
        return setState({ kind: "editing", signIn: true });
      const body = ErrorEnvelope.safeParse(await response.json());
      setState({
        kind: "editing",
        error: body.success
          ? body.data.error.message
          : "Your enquiry could not be sent. Try again shortly.",
      });
    } catch {
      setState({
        kind: "editing",
        error:
          "Your enquiry could not be sent. Check your connection and retry.",
      });
    }
  }

  if (state.kind === "sent")
    return (
      <div
        ref={confirmation}
        role="status"
        tabIndex={-1}
        className="flex flex-col gap-1"
      >
        <p className="font-semibold">Enquiry sent</p>
        <p className="text-sm text-secondary">
          The seller decides whether and when to contact you. Never pay a
          deposit before you have seen the vehicle and its papers.
        </p>
      </div>
    );

  const sending = state.kind === "sending";
  return (
    <form ref={form} noValidate onSubmit={send} className="flex flex-col gap-4">
      <TextAreaField
        label="Message"
        required
        maxLength={1000}
        value={message}
        disabled={sending}
        error={errors.message}
        onChange={(event) => {
          setTyped(event.target.value);
          writeDraft(draftKey, event.target.value);
        }}
      />
      <div className="min-h-11">
        <Checkbox
          label="Share my message and my account email address with this seller so they can contact me."
          checked={consent}
          disabled={sending}
          error={errors.consent}
          onChange={(event) => setConsent(event.target.checked)}
        />
      </div>
      {state.kind === "editing" && state.error ? (
        <p role="alert" className="text-sm font-medium text-danger">
          {state.error}
        </p>
      ) : null}
      {state.kind === "editing" && state.signIn ? (
        <div role="alert" className="flex flex-col gap-3">
          <p className="text-sm">
            Sign in to send your enquiry, then continue back to this listing.
            You will need to tick the consent box again.
          </p>
          <Link
            href={loginHref(returnPath)}
            className={buttonClasses("secondary")}
          >
            Sign in to EVONE
          </Link>
        </div>
      ) : null}
      <Button type="submit" disabled={sending}>
        {sending ? "Sending…" : "Send enquiry"}
      </Button>
    </form>
  );
}
