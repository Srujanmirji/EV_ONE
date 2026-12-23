"use client";

import { useState } from "react";
import { Button, TextField } from "@evone/ui";
import { ArticleUnpublish } from "@evone/contracts";

export function UnpublishForm({
  version,
  busy,
  onUnpublish,
}: {
  version: number;
  busy: boolean;
  onUnpublish: (input: { version: number; reason: string }) => void;
}) {
  const [error, setError] = useState<string>();
  return (
    <form
      noValidate
      className="space-y-4 rounded-card border border-control bg-paper p-6"
      onSubmit={(event) => {
        event.preventDefault();
        const parsed = ArticleUnpublish.safeParse({
          version,
          reason: new FormData(event.currentTarget).get("reason"),
        });
        setError(
          parsed.success
            ? undefined
            : "Give a reason (at least 10 characters).",
        );
        if (parsed.success) onUnpublish(parsed.data);
      }}
    >
      <TextField
        label="Reason for unpublishing"
        hint="The article leaves the public site and returns to draft."
        name="reason"
        required
        maxLength={500}
        disabled={busy}
        error={error}
      />
      <Button type="submit" variant="secondary" disabled={busy}>
        Unpublish
      </Button>
    </form>
  );
}
