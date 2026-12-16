// @vitest-environment jsdom
import React from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { ProductCard } from "./product-card";

const product = {
  id: "27b7105e-4772-4827-b8a8-04b481e98d10",
  slug: "demo-cable",
  name: "DEMO cable",
  description: "DEMO synthetic product.",
  pricePaise: "149950",
  category: "DEMO Charging",
  inStock: true,
  isDemo: true,
};

afterEach(cleanup);

it("makes no fit claim when no vehicle is chosen", () => {
  render(<ProductCard href="/x" product={{ ...product, fit: null }} />);
  expect(screen.queryByText(/fit/i)).toBeNull();
});

it.each([
  ["CONFIRMED", "Confirmed to fit your vehicle"],
  ["NOT_CHECKED", "Fit not checked for your vehicle"],
] as const)("labels %s as '%s'", (fit, label) => {
  render(<ProductCard href="/x" product={{ ...product, fit }} />);
  screen.getByText(label);
});
