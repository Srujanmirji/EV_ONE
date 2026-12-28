import { it, expect } from "vitest";
import {
  CatalogueDocument,
  CatalogueDraftCreate,
  CatalogueDraftReview,
  missingCatalogueSources,
} from "./catalogue-editor.js";
const document = {
  brand: { name: "DEMO Brand", slug: "demo-brand" },
  model: {
    name: "DEMO Model",
    slug: "demo-model",
    vehicleType: "SCOOTER",
    availability: "UNKNOWN",
    releaseDate: null,
  },
  variants: [
    {
      name: "DEMO Variant",
      slug: "demo-variant",
      specs: {
        batteryKwh: 2,
        claimedRange: null,
        motorKw: null,
        chargingAcKw: null,
        chargingDcKw: null,
        warrantyText: null,
      },
      sources: [],
    },
  ],
};
it("allows incomplete citation coverage only while drafting", () => {
  const draft = CatalogueDocument.parse(document);
  expect(missingCatalogueSources(draft)).toEqual(["Variant 1: BATTERY_KWH"]);
  draft.variants[0]!.specs.batteryKwh = null;
  expect(missingCatalogueSources(draft)).toEqual([]);
});
it("rejects unknown fields, duplicate slugs, invalid units and credential URLs", () => {
  const invalid = [
    { ...document, reviewerId: "caller" },
    { ...document, variants: [document.variants[0], document.variants[0]] },
    {
      ...document,
      variants: [
        {
          ...document.variants[0],
          specs: { ...document.variants[0]!.specs, batteryKwh: 0 },
        },
      ],
    },
    {
      ...document,
      variants: [
        {
          ...document.variants[0],
          sources: [
            {
              fieldName: "BATTERY_KWH",
              valueText: "test",
              sourceUrl: "https://name:secret@example.com",
              sourceKind: "OTHER",
              effectiveAt: null,
            },
          ],
        },
      ],
    },
  ];
  for (const input of invalid)
    expect(CatalogueDocument.safeParse(input).success).toBe(false);
});
it("requires explicit source review and meaningful rejection reason", () => {
  expect(
    CatalogueDraftReview.safeParse({
      version: 1,
      decision: "APPROVE",
      reviewedSources: false,
    }).success,
  ).toBe(false);
  expect(
    CatalogueDraftReview.safeParse({
      version: 1,
      decision: "REJECT",
      reviewedSources: false,
      reason: "no",
    }).success,
  ).toBe(false);
  expect(
    CatalogueDraftReview.safeParse({
      version: 1,
      decision: "APPROVE",
      reviewedSources: true,
    }).success,
  ).toBe(true);
});

it("does not accept unsourced availability or release dates", () => {
  expect(
    CatalogueDocument.safeParse({
      ...document,
      model: {
        ...document.model,
        availability: "UPCOMING",
        releaseDate: "2027-01-01",
      },
    }).success,
  ).toBe(false);
});

it("accepts a new entry, a correction or an archive request, never a mix", () => {
  const modelId = "3f1c2a9e-8b7d-4c6e-9a1b-2d3e4f5a6b7c";
  const note = "DEMO the published value was wrong";
  const correction = { change: "CORRECTION", modelId, note };
  const archive = {
    change: "ARCHIVE_VARIANT",
    modelId,
    variantSlug: "demo-variant",
    note,
  };
  for (const input of [{ document }, correction, archive])
    expect(CatalogueDraftCreate.safeParse(input).success).toBe(true);
  for (const input of [
    {},
    { ...correction, document },
    { ...correction, variantSlug: "demo-variant" },
    { ...correction, note: "  short    " },
    { ...correction, note: "x".repeat(501) },
    { ...correction, modelId: "demo-model" },
    { ...archive, variantSlug: undefined },
    { ...archive, variantSlug: "Not A Slug" },
    { ...archive, change: "NEW" },
  ])
    expect(CatalogueDraftCreate.safeParse(input).success).toBe(false);
});
