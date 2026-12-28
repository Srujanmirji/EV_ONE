// @vitest-environment jsdom
import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { UsedEvFilterForm } from "./filter-form";

afterEach(cleanup);

const brands = [
  { id: "1", slug: "demo-motors", name: "DEMO Motors" },
  { id: "2", slug: "demo-other", name: "DEMO Other" },
].map((b) => ({ ...b, vehicleTypes: ["CAR" as const], isDemo: true }));
const models = [{ slug: "demo-hatch", name: "DEMO Hatch" }];

const form = (filters: object) =>
  render(
    <UsedEvFilterForm
      brands={brands}
      models={models}
      filters={{ sort: "PRICE_ASC", ...filters }}
      idPrefix="desktop"
    />,
  );
const sent = () =>
  Object.fromEntries(new FormData(document.querySelector("form")!));

it("shows every filter as a labelled control holding its value", () => {
  form({
    sellerType: "DEALER",
    brandSlug: "demo-motors",
    modelSlug: "demo-hatch",
    minPriceInr: "500000",
    maxYear: 2024,
  });
  expect(sent()).toMatchObject({
    sellerType: "DEALER",
    brandSlug: "demo-motors",
    modelSlug: "demo-hatch",
    minPriceInr: "500000",
    maxYear: "2024",
  });
  for (const label of [
    "Seller type",
    "Model",
    "Min price (₹)",
    "Max model year",
  ])
    expect(screen.getByLabelText(label).getAttribute("type")).not.toBe(
      "hidden",
    );
});

it("does not submit the old model once the brand changes", () => {
  form({ brandSlug: "demo-motors", modelSlug: "demo-hatch" });
  const brand = screen.getByLabelText("Brand");
  fireEvent.change(brand, { target: { value: "demo-other" } });
  expect(sent()).not.toHaveProperty("modelSlug");
  expect(screen.queryByRole("option", { name: "DEMO Hatch" })).toBeNull();
  fireEvent.change(brand, { target: { value: "demo-motors" } });
  expect(sent().modelSlug).toBe("demo-hatch");
});

it("keeps a model from a link without a brand visible", () => {
  form({ modelSlug: "demo-loose" });
  expect(sent().modelSlug).toBe("demo-loose");
});

it("keeps a price bound that is not whole rupees", () => {
  form({ minPricePaise: "50000001", maxPricePaise: "95000050" });
  expect(sent()).toMatchObject({
    minPriceInr: "500000.01",
    maxPriceInr: "950000.50",
  });
});
