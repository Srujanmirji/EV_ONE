import { parseSavings } from "../src/lib/calculator";
import { emptySavingsValues, exampleSavingsValues } from "../src/lib/shared";

it("converts the premium to integer paise", () => {
  const parsed = parseSavings({
    ...exampleSavingsValues,
    purchasePriceDeltaInr: "-1234.56",
  });
  expect(parsed).toMatchObject({
    ok: true,
    input: { monthlyKm: 1000, purchasePriceDeltaPaise: -123456 },
  });
});

it("asks for every required field but not the premium", () => {
  const parsed = parseSavings(emptySavingsValues);
  expect(parsed.ok).toBe(false);
  expect(Object.keys(parsed.ok ? {} : parsed.fields)).toHaveLength(5);
});

it.each([
  ["monthlyKm", "abc", "Enter a number."],
  ["monthlyKm", "20001", "Enter a number from 0 to 20,000."],
  ["evKwhPerKm", "0.1234567", "Use up to six decimal places."],
  [
    "purchasePriceDeltaInr",
    "1.234",
    "Enter rupees with up to two decimal places.",
  ],
])("rejects %s = %s", (key, value, message) => {
  const parsed = parseSavings({ ...exampleSavingsValues, [key]: value });
  expect(parsed).toEqual({ ok: false, fields: { [key]: message } });
});
