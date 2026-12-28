"use client";

import { ChargerReportCreate, ErrorEnvelope } from "@evone/contracts";
import { Button, buttonClasses, SelectField, TextAreaField } from "@evone/ui";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { loginHref, parseDestination } from "@/lib/auth/destination";
import { useSessionDraft } from "@/lib/session-draft";

const categories = {
  NOT_WORKING: "The charger is not working",
  WRONG_DETAILS: "The details are wrong",
  BLOCKED_ACCESS: "I could not get to it",
  NO_SUCH_STATION: "There is no station here",
  OTHER: "Something else",
} as const;

type State =
  | { kind: "editing"; error?: string; signIn?: boolean }
  | { kind: "sending" }
  | { kind: "sent" };

export function ReportForm({ stationId }: { stationId: string }) {
  const [noteError, setNoteError] = useState<string>();
  const [state, setState] = useState<State>({ kind: "editing" });
  const noteKey = `evone:report:station:${stationId}`;
  const [note, setNote] = useSessionDraft(noteKey);
  const [category, setCategory] = useSessionDraft(`${noteKey}:category`);

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = event.currentTarget.elements;
    const form = new FormData(event.currentTarget);
    const text = String(form.get("note")).trim();
    const parsed = ChargerReportCreate.safeParse({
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
    try {
      const response = await fetch(
        `/charging/api/stations/${stationId}/reports`,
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
        return setState({ kind: "editing", signIn: true });
      const body = ErrorEnvelope.safeParse(await response.json());
      setState({
        kind: "editing",
        error: body.success
          ? body.data.error.message
          : "Your report could not be sent. Try again shortly.",
      });
    } catch {
      setState({
        kind: "editing",
        error: "Your report could not be sent. Check your connection.",
      });
    }
  }

  if (state.kind === "sent")
    return (
      <p role="status" className="font-semibold">
        Report sent. Our team will check it.
      </p>
    );

  const sending = state.kind === "sending";
  return (
    <>
      <p className="mb-4 text-secondary">
        You need to sign in to send a report.
      </p>
      <form noValidate onSubmit={send} className="flex flex-col gap-4">
        <SelectField
          label="What is wrong"
          name="category"
          value={category || Object.keys(categories)[0]}
          onChange={(event) => setCategory(event.target.value)}
          disabled={sending}
        >
          {Object.entries(categories).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </SelectField>
        <TextAreaField
          label="Details"
          hint="Needed for “Something else”. Leave out personal details."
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
        {state.kind === "editing" && state.signIn ? (
          <div role="alert" className="flex flex-col gap-3">
            <p className="text-sm">Sign in to report a problem.</p>
            <Link
              href={loginHref(parseDestination(`/charging/${stationId}`))}
              className={buttonClasses("secondary")}
            >
              Sign in to EVONE
            </Link>
          </div>
        ) : null}
        <Button type="submit" disabled={sending}>
          {sending ? "Sending…" : "Send report"}
        </Button>
      </form>
    </>
  );
}
