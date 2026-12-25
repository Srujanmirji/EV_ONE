import type { SavingsRequest } from "@evone/contracts";
import { useRef, useState } from "react";
import { AccessibilityInfo } from "react-native";
import {
  Button,
  Card,
  ErrorView,
  Fact,
  Field,
  Screen,
  T,
} from "../components/ui";
import { estimateSavings } from "../lib/api";
import { parseSavings } from "../lib/calculator";
import {
  emptySavingsValues,
  exampleSavingsValues,
  formatPaise,
  savingsFields,
  type SavingsFormKey,
} from "../lib/shared";

type SavingsResult = Awaited<ReturnType<typeof estimateSavings>>;

type State =
  | { kind: "empty" }
  | { kind: "pending" }
  | { kind: "error"; message: string }
  | { kind: "ok"; input: SavingsRequest; result: SavingsResult };

export default function CalculatorScreen() {
  const [values, setValues] = useState(emptySavingsValues);
  const [errors, setErrors] = useState<Partial<Record<SavingsFormKey, string>>>(
    {},
  );
  const [state, setState] = useState<State>({ kind: "empty" });
  // Editing the form makes any answer still on its way stale.
  const request = useRef(0);

  const change = (next: typeof values) => {
    request.current += 1;
    setValues(next);
    setErrors({});
    setState({ kind: "empty" });
  };

  const calculate = async () => {
    const parsed = parseSavings(values);
    if (!parsed.ok) {
      setErrors(parsed.fields);
      AccessibilityInfo.announceForAccessibility(
        "Correct the highlighted fields.",
      );
      return;
    }
    setErrors({});
    setState({ kind: "pending" });
    const id = ++request.current;
    try {
      const result = await estimateSavings(parsed.input);
      if (id !== request.current) return;
      setState({ kind: "ok", input: parsed.input, result });
      AccessibilityInfo.announceForAccessibility("Estimate ready.");
    } catch (error) {
      if (id !== request.current) return;
      setState({
        kind: "error",
        message: error instanceof Error ? error.message : "Please try again.",
      });
    }
  };

  return (
    <Screen>
      <T variant="muted">
        Enter your own values, or load an illustrative example. Your inputs are
        not saved.
      </T>
      <Button
        label="Load illustrative example"
        secondary
        onPress={() => change(exampleSavingsValues)}
      />
      {savingsFields.map((field) => (
        <Field
          key={field.key}
          label={field.label}
          hint={field.hint}
          error={errors[field.key]}
          value={values[field.key]}
          // The premium may be negative, which number pads cannot type.
          keyboardType={
            field.key === "purchasePriceDeltaInr"
              ? "numbers-and-punctuation"
              : "decimal-pad"
          }
          onChangeText={(text) => change({ ...values, [field.key]: text })}
        />
      ))}
      <Button
        label={state.kind === "pending" ? "Calculating" : "Calculate estimate"}
        busy={state.kind === "pending"}
        onPress={() => void calculate()}
      />

      {state.kind === "empty" ? (
        <T variant="muted">
          Your monthly and annual comparison will appear here.
        </T>
      ) : state.kind === "error" ? (
        <ErrorView
          failure={{ message: state.message, notFound: false }}
          onRetry={() => void calculate()}
        />
      ) : state.kind === "ok" ? (
        <Result input={state.input} result={state.result} />
      ) : null}
    </Screen>
  );
}

function Result({
  input,
  result,
}: {
  input: SavingsRequest;
  result: SavingsResult;
}) {
  const extra = result.annualEnergySavingsPaise < 0;
  const payback =
    input.purchasePriceDeltaPaise === undefined
      ? "Add an optional EV purchase premium to estimate payback."
      : input.purchasePriceDeltaPaise <= 0
        ? "No extra purchase cost to recover."
        : result.estimatedPaybackMonths === null
          ? "No payback estimate for these values."
          : `${result.estimatedPaybackMonths.toLocaleString("en-IN")} months to recover the premium from energy savings alone.`;
  return (
    <Card>
      <T variant="muted">
        {extra
          ? "Additional energy cost per year"
          : "Estimated energy savings per year"}
      </T>
      <T variant="h1">
        {formatPaise(Math.abs(result.annualEnergySavingsPaise))}
      </T>
      <T variant="small">
        {formatPaise(Math.abs(result.monthlyEnergySavingsPaise))} per month
      </T>
      <Fact
        name="Petrol / diesel per month"
        value={formatPaise(result.iceMonthlyCostPaise)}
      />
      <Fact
        name="Electricity per month"
        value={formatPaise(result.evMonthlyCostPaise)}
      />
      <Fact
        name="Petrol / diesel per year"
        value={formatPaise(result.iceAnnualCostPaise)}
      />
      <Fact
        name="Electricity per year"
        value={formatPaise(result.evAnnualCostPaise)}
      />
      <Fact name="Simple energy payback" value={payback} />
      <T variant="small">
        An estimate, not a guarantee. Excludes maintenance, depreciation,
        charging losses and finance.
      </T>
    </Card>
  );
}
