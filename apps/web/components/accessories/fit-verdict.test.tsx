// @vitest-environment jsdom
import React from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { FitVerdict } from "./fit-verdict";

afterEach(cleanup);

const titles = ["Confirmed to fit", "Fit not confirmed", "Does not fit"];

it.each([
  ["CONFIRMED", "Confirmed to fit"],
  ["UNCONFIRMED", "Fit not confirmed"],
  ["INCOMPATIBLE", "Does not fit"],
] as const)("%s is labelled only '%s'", (fit, label) => {
  render(<FitVerdict fit={fit} vehicle="DEMO scooter" />);
  screen.getByText(label);
  for (const other of titles.filter((title) => title !== label))
    expect(screen.queryByText(other)).toBeNull();
});
