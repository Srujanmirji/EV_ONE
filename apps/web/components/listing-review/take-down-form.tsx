"use client";
import { useEffect, useRef, useState } from "react";
import { Button, TextField } from "@evone/ui";
import { ListingTakeDownRequest } from "@evone/contracts";

/** Takes a live listing down: a reason first, then a separate confirmation. */
export function TakeDownForm({
  busy,
  onTakeDown,
}: {
  busy: boolean;
  onTakeDown: (reason: string) => void;
}) {
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string>();
  // The validated reason while the confirmation is open.
  const [confirming, setConfirming] = useState<string | null>(null);
  const question = useRef<HTMLParagraphElement>(null);
  const field = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (confirming !== null) question.current?.focus();
  }, [confirming]);

  return (
    <form
      noValidate
      className="space-y-4 rounded-card border border-control bg-paper p-6"
      onSubmit={(event) => {
        event.preventDefault();
        const parsed = ListingTakeDownRequest.shape.reason.safeParse(reason);
        setError(parsed.error?.issues[0]?.message);
        setConfirming(parsed.success ? parsed.data : null);
      }}
    >
      <h3 className="font-display text-xl font-semibold">Take down</h3>
      <div ref={field}>
        <TextField
          label="Reason for taking it down"
          hint="The seller is told this. At least 10 characters."
          name="reason"
          value={reason}
          onChange={(event) => {
            setReason(event.target.value);
            setConfirming(null);
          }}
          // Enter must not start a permanent decision.
          onKeyDown={(event) => {
            if (event.key === "Enter") event.preventDefault();
          }}
          maxLength={500}
          disabled={busy}
          error={error}
        />
      </div>
      {confirming === null ? (
        <Button type="submit" variant="secondary" disabled={busy}>
          Take down listing
        </Button>
      ) : (
        <div className="space-y-3 border-t border-line pt-4">
          <p ref={question} tabIndex={-1} className="scroll-mt-24">
            Take down this listing? Buyers stop seeing it at once, and your
            reason is recorded permanently.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button disabled={busy} onClick={() => onTakeDown(confirming)}>
              Confirm take-down
            </Button>
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => {
                setConfirming(null);
                field.current?.querySelector("input")?.focus();
              }}
            >
              Cancel
            </Button>
          </div>
        </div>
      )}
    </form>
  );
}
