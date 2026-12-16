"use client";
import { useState } from "react";
import { Button, TextField } from "@evone/ui";
import type { AdminProduct } from "@evone/contracts";

export function StockForm({
  inventory,
  busy,
  onSave,
}: {
  inventory: AdminProduct["inventory"];
  busy: boolean;
  onSave: (onHand: number) => void;
}) {
  const [value, setValue] = useState(String(inventory.onHand));
  const [error, setError] = useState<string>();
  return (
    <form
      noValidate
      className="space-y-4 border-t border-line pt-8"
      onSubmit={(event) => {
        event.preventDefault();
        const onHand = /^\d{1,7}$/.test(value.trim()) ? Number(value) : NaN;
        const valid = onHand <= 1_000_000 && onHand >= inventory.reserved;
        setError(
          valid
            ? undefined
            : inventory.reserved
              ? `Enter a whole number from ${inventory.reserved} (already reserved) to 10,00,000.`
              : "Enter a whole number from 0 to 10,00,000.",
        );
        if (valid) onSave(onHand);
      }}
    >
      <h3 className="font-display text-xl font-semibold">Stock</h3>
      <TextField
        label="Units on hand"
        hint={`${inventory.reserved} reserved for buyers.`}
        inputMode="numeric"
        maxLength={7}
        value={value}
        disabled={busy}
        error={error}
        onChange={(event) => setValue(event.target.value)}
      />
      <Button type="submit" variant="secondary" disabled={busy}>
        Save stock
      </Button>
    </form>
  );
}
