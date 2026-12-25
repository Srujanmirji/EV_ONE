import { SavingsRequest } from "@evone/contracts";
import {
  savingsFields,
  type SavingsFormKey,
  type SavingsFormValues,
} from "./shared";

/** Same rules as the web form, on plain strings instead of FormData. */
export function parseSavings(values: SavingsFormValues) {
  const fields: Partial<Record<SavingsFormKey, string>> = {};
  const raw: Record<string, number> = {};
  for (const { key, min, max } of savingsFields) {
    const text = values[key].trim();
    const optional = key === "purchasePriceDeltaInr";
    if (!text) {
      if (!optional) fields[key] = "Enter a number.";
      continue;
    }
    const value = Number(text);
    if (!Number.isFinite(value)) fields[key] = "Enter a number.";
    else if (value < min || value > max)
      fields[key] =
        `Enter a number from ${min.toLocaleString("en-IN")} to ${max.toLocaleString("en-IN")}.`;
    else if (Number(value.toFixed(optional ? 2 : 6)) !== value)
      fields[key] = optional
        ? "Enter rupees with up to two decimal places."
        : "Use up to six decimal places.";
    else if (optional) raw.purchasePriceDeltaPaise = Math.round(value * 100);
    else raw[key] = value;
  }
  if (Object.keys(fields).length) return { ok: false as const, fields };
  return { ok: true as const, input: SavingsRequest.parse(raw) };
}
