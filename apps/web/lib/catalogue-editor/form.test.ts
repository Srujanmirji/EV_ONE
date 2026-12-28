import { expect, it } from "vitest";
import { documentChanges, emptyDocument } from "./form";

function base() {
  const document = emptyDocument();
  document.model.name = "DEMO Model";
  document.variants[0] = {
    ...document.variants[0]!,
    name: "DEMO Variant",
    slug: "demo-variant",
    sources: (["BATTERY_KWH", "MOTOR_KW"] as const).map((fieldName) => ({
      fieldName,
      valueText: "DEMO wording",
      sourceUrl: "https://example.com/synthetic-source",
      sourceKind: "OTHER" as const,
      effectiveAt: null,
    })),
  };
  return document;
}

it("finds no change when only the citation order differs", () => {
  const next = base();
  next.variants[0]!.sources.reverse();
  expect(documentChanges(base(), next)).toEqual([]);
});

it("lists names, type, specs, range, warranty and every citation part", () => {
  const next = base();
  next.model.name = "DEMO Model 2";
  next.model.vehicleType = "CAR";
  const variant = next.variants[0]!;
  variant.name = "DEMO Variant 2";
  variant.specs.chargingDcKw = 50;
  variant.specs.claimedRange = { km: 90, standard: "OEM_UNSPECIFIED" };
  variant.specs.warrantyText = "DEMO warranty";
  variant.sources[0]!.effectiveAt = "2026-01-01";
  const changes = documentChanges(base(), next);
  expect(changes.map((change) => change.label)).toEqual([
    "Model name",
    "Vehicle type",
    "Variant 1 Variant name",
    "Variant 1 DC charging (kW)",
    "Variant 1 Claimed range (km)",
    "Variant 1 Range test standard",
    "Variant 1 Warranty wording",
    "Variant 1 Battery citation",
  ]);
  expect(changes[3]).toMatchObject({ before: "Not stated", after: "50" });
  for (const part of ["valueText", "sourceUrl", "sourceKind"] as const) {
    const edited = base();
    Object.assign(edited.variants[0]!.sources[1]!, {
      [part]: part === "sourceKind" ? "REGISTRY" : "https://example.com/other",
    });
    expect(documentChanges(base(), edited)).toHaveLength(1);
  }
});
