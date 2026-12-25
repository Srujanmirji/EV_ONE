/** Rupees as typed ("1,50,000.50") to integer paise, or NaN. */
export function paiseFrom(rupees: string) {
  const text = rupees.replaceAll(",", "").trim();
  return /^\d{1,9}(\.\d{1,2})?$/.test(text)
    ? Math.round(Number(text) * 100)
    : Number.NaN;
}

export const numberFrom = (text: string) =>
  text.trim() ? Number(text) : Number.NaN;
