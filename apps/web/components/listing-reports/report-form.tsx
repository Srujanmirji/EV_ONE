"use client";

import { ErrorEnvelope, ListingReportCreate } from "@evone/contracts";
import { Button, SelectField, TextAreaField } from "@evone/ui";
import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { loginHref, parseDestination } from "@/lib/auth/destination";
import { reportCategories } from "@/lib/listing-reports/categories";
import { readDraft, useSessionDraft } from "@/lib/session-draft";

type State =
  { kind: "editing"; error?: string } | { kind: "sending" } | { kind: "sent" };

export function ReportListing({
  listingId,
  slug,
}: {
  listingId: string;
  slug: string;
}) {
  const [noteError, setNoteError] = useState<string>();
  const [state, setState] = useState<State>({ kind: "editing" });
  const noteKey = `evone:report:listing:${listingId}`;
  const categoryKey = `${noteKey}:category`;
  const [note, setNote] = useSessionDraft(noteKey);
  const [category, setCategory] = useSessionDraft(categoryKey);
  const details = useRef<HTMLDetailsElement>(null);

  // Opened once: an `open` prop would close the panel when the note is cleared.
  useEffect(() => {
    if (readDraft(noteKey) || readDraft(categoryKey))
      details.current!.open = true;
  }, [noteKey, categoryKey]);

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = event.currentTarget.elements;
    const form = new FormData(event.currentTarget);
    const text = String(form.get("note")).trim();
    const parsed = ListingReportCreate.safeParse({
      category: form.get("category"),
      ...(text ? { note: text } : {}),
    });
    if (!parsed.success) {
      setNoteError("Say what is wrong in 10 to 500 characters.");
      // The category is a fixed list, so only the note can be invalid.
      (fields.namedItem("note") as HTMLTextAreaElement).focus();
      return;
    }
    setNoteError(undefined);
    setState({ kind: "sending" });
    const failed = (error: string) => setState({ kind: "editing", error });
    try {
      const response = await fetch(
        `/listing-reports/api/listings/${listingId}/reports`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(parsed.data),
          cache: "no-store",
          signal: AbortSignal.timeout(10000),
        },
      );
      if (response.ok) {
        setNote("");
        setCategory("");
        return setState({ kind: "sent" });
      }
      if (response.status === 401)
        return failed("Sign in to report this listing, using the link above.");
      const body = ErrorEnvelope.safeParse(await response.json());
      failed(
        body.success
          ? body.data.error.message
          : "Your report could not be sent. Try again shortly.",
      );
    } catch {
      failed("Your report could not be sent. Check your connection.");
    }
  }

  const sending = state.kind === "sending";
  return (
    <details ref={details}>
      <summary className="min-h-11 cursor-pointer py-3 text-sm text-secondary">
        Report this listing
      </summary>
      {state.kind === "sent" ? (
        // Takes focus because the button that had it is gone.
        <p
          ref={(node) => node?.focus()}
          tabIndex={-1}
          role="status"
          className="font-semibold"
        >
          Report sent. Our team will check it.
        </p>
      ) : (
        <div className="flex flex-col gap-4 pt-2">
          <p className="text-sm text-secondary">
            You need to be signed in to send a report.
          </p>
          <Link
            href={loginHref(parseDestination(`/used-evs/${slug}`))}
            className="inline-flex min-h-11 items-center self-start text-sm underline underline-offset-4"
          >
            Not signed in? Sign in to EVONE first
          </Link>
          <form noValidate onSubmit={send} className="flex flex-col gap-4">
            <SelectField
              label="What is wrong"
              name="category"
              value={category || Object.keys(reportCategories)[0]}
              onChange={(event) => setCategory(event.target.value)}
              disabled={sending}
            >
              {Object.entries(reportCategories).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </SelectField>
            <TextAreaField
              label="Details"
              hint="Needed for “Something else”. Do not include phone numbers or payment details."
              name="note"
              value={note}
              onChange={(event) => setNote(event.target.value)}
              maxLength={500}
              disabled={sending}
              error={noteError}
            />
            {state.kind === "editing" && state.error ? (
              <p role="alert" className="text-sm font-medium text-danger">
                {state.error}
              </p>
            ) : null}
            <Button type="submit" variant="secondary" disabled={sending}>
              {sending ? "Sending…" : "Send report"}
            </Button>
          </form>
        </div>
      )}
    </details>
  );
}
