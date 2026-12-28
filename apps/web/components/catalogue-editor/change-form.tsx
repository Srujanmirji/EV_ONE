"use client";
import { useRef, useState } from "react";
import { Button, SelectField, TextAreaField } from "@evone/ui";
import { CatalogueDraftCreate } from "@evone/contracts";
import type { CatalogueDraftView } from "@evone/contracts";

/** Starts a correction or an archive request from a published draft. */
export function ChangeForm({
  draft,
  busy,
  onStart,
  onDirty,
}: {
  draft: CatalogueDraftView;
  busy: boolean;
  onStart: (input: CatalogueDraftCreate) => Promise<void>;
  onDirty: () => void;
}) {
  const [change, setChange] = useState("CORRECTION");
  const [error, setError] = useState<string>();
  const summary = useRef<HTMLDivElement>(null);
  const archive = change === "ARCHIVE_VARIANT";
  return (
    <form
      aria-label="Change this published vehicle"
      className="space-y-5 rounded-card border border-control bg-paper p-6"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        const parsed = CatalogueDraftCreate.safeParse({
          change,
          modelId: draft.modelId,
          note: String(form.get("note")),
          ...(archive ? { variantSlug: String(form.get("variantSlug")) } : {}),
        });
        // The id and both selects come from the record; only the note is typed.
        if (!parsed.success) {
          setError("Write 10 to 500 characters explaining the change.");
          requestAnimationFrame(() => summary.current?.focus());
          return;
        }
        setError(undefined);
        void onStart(parsed.data);
      }}
    >
      <h3 className="font-display text-xl font-semibold">
        Change this published vehicle
      </h3>
      <p className="text-sm text-secondary">
        A change starts from the record as it is public now, which may differ
        from this draft. Nothing public changes until a different admin
        approves.
      </p>
      {error ? (
        <div ref={summary} role="alert" tabIndex={-1} className="text-danger">
          Check the note for this change.
        </div>
      ) : null}
      <SelectField
        label="Change type"
        value={change}
        disabled={busy}
        onChange={(event) => setChange(event.target.value)}
      >
        <option value="CORRECTION">Correct details</option>
        <option value="ARCHIVE_VARIANT">Archive a variant</option>
      </SelectField>
      {archive ? (
        <SelectField
          label="Variant to archive"
          name="variantSlug"
          hint="Listed from this draft, so it may include archived or renamed variants."
          disabled={busy}
        >
          {draft.document.variants.map((variant) => (
            <option key={variant.slug} value={variant.slug}>
              {variant.name}
            </option>
          ))}
        </SelectField>
      ) : null}
      <TextAreaField
        label="Note for the reviewer"
        hint="Why this is needed, in 10 to 500 characters. Not shown publicly."
        name="note"
        required
        rows={3}
        maxLength={500}
        disabled={busy}
        error={error}
        onChange={onDirty}
      />
      <Button type="submit" disabled={busy}>
        {archive ? "Start archive request" : "Start correction"}
      </Button>
    </form>
  );
}
