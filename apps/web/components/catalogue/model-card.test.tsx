// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { ModelCard } from "./model-card";

afterEach(cleanup);

it.each([
  [0, "No variants are published"],
  [1, "Specifications not published yet"],
])("words a card with %i published variants", (variantCount, text) => {
  render(
    <ModelCard
      model={{
        id: "27b7105e-4772-4827-b8a8-04b481e98d10",
        slug: "demo-model",
        name: "DEMO Model",
        vehicleType: "CAR",
        availability: "UNKNOWN",
        releaseDate: null,
        isDemo: true,
        brand: {
          id: "27b7105e-4772-4827-b8a8-04b481e98d11",
          slug: "demo-brand",
          name: "DEMO Brand",
        },
        specSummary: {
          variantCount,
          batteryKwh: null,
          claimedRanges: [],
          reviewedSourceCount: 0,
          lastReviewedAt: null,
        },
      }}
    />,
  );
  expect(screen.getByText(text)).toBeTruthy();
});
