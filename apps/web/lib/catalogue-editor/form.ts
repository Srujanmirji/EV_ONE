import type { CatalogueDocument } from "@evone/contracts";
import { SpecField } from "@evone/contracts";

export const specFields = [
  {
    key: "batteryKwh",
    field: "BATTERY_KWH",
    label: "Battery (kWh)",
    max: 9999.99,
  },
  {
    key: "motorKw",
    field: "MOTOR_KW",
    label: "Motor output (kW)",
    max: 9999.99,
  },
  {
    key: "chargingAcKw",
    field: "CHARGING_AC_KW",
    label: "AC charging (kW)",
    max: 999.99,
  },
  {
    key: "chargingDcKw",
    field: "CHARGING_DC_KW",
    label: "DC charging (kW)",
    max: 9999.99,
  },
] as const;
export const specLabels: Record<string, string> = {
  BATTERY_KWH: "Battery",
  CLAIMED_RANGE: "Claimed range",
  MOTOR_KW: "Motor output",
  CHARGING_AC_KW: "AC charging",
  CHARGING_DC_KW: "DC charging",
  WARRANTY: "Warranty",
};
const fieldLabels: Record<string, string> = {
  "brand.name": "Brand name",
  "brand.slug": "Brand slug",
  "model.name": "Model name",
  "model.slug": "Model slug",
  "model.vehicleType": "Vehicle type",
  name: "Variant name",
  slug: "Variant slug",
  ...Object.fromEntries(
    specFields.map((spec) => [`specs.${spec.key}`, spec.label]),
  ),
  "specs.claimedRange.km": "Claimed range (km)",
  "specs.claimedRange.standard": "Range test standard",
  "specs.warrantyText": "Warranty wording",
};
const sourceLabels: Record<string, string> = {
  sourceUrl: "source URL",
  valueText: "cited wording",
  sourceKind: "source type",
  effectiveAt: "effective date",
  fieldName: "citation",
};
/** The readable name of a validation path and the name of its form control. */
export function fieldTarget(path: string): { label: string; name: string } {
  const [, index, rest = ""] = /^variants\.(\d+)\.(.+)$/.exec(path) ?? [];
  if (!index) return { label: fieldLabels[path] ?? "Variants", name: path };
  const variant = `Variant ${Number(index) + 1}`;
  const [, field = "", part = ""] = /^sources\.(\w+)\.(\w+)$/.exec(rest) ?? [];
  if (!field)
    return { label: `${variant} ${fieldLabels[rest] ?? ""}`, name: path };
  return {
    label: `${variant} ${specLabels[field]} ${sourceLabels[part]}`,
    name: part === "fieldName" ? path.replace(/fieldName$/, "sourceUrl") : path,
  };
}
export function emptyVariant(): CatalogueDocument["variants"][number] {
  return {
    name: "",
    slug: "",
    specs: {
      batteryKwh: null,
      claimedRange: null,
      motorKw: null,
      chargingAcKw: null,
      chargingDcKw: null,
      warrantyText: null,
    },
    sources: [],
  };
}
export function emptyDocument(): CatalogueDocument {
  return {
    brand: { name: "", slug: "" },
    model: {
      name: "",
      slug: "",
      vehicleType: "SCOOTER",
      availability: "UNKNOWN",
      releaseDate: null,
    },
    variants: [emptyVariant()],
  };
}
/** Keep empty specs null; malformed numbers reach Zod as NaN, never guessed zero. */
export function documentFromForm(form: FormData, count: number): unknown {
  const text = (key: string) => String(form.get(key) ?? "").trim();
  const number = (key: string) => (text(key) === "" ? null : Number(text(key)));
  return {
    brand: { name: text("brand.name"), slug: text("brand.slug") },
    model: {
      name: text("model.name"),
      slug: text("model.slug"),
      vehicleType: text("model.vehicleType"),
      availability: "UNKNOWN",
      releaseDate: null,
    },
    variants: Array.from({ length: count }, (_, index) => {
      const base = `variants.${index}`;
      const range = number(`${base}.specs.claimedRange.km`);
      return {
        name: text(`${base}.name`),
        slug: text(`${base}.slug`),
        specs: {
          ...Object.fromEntries(
            specFields.map((spec) => [
              spec.key,
              number(`${base}.specs.${spec.key}`),
            ]),
          ),
          claimedRange:
            range === null
              ? null
              : {
                  km: range,
                  standard: text(`${base}.specs.claimedRange.standard`),
                },
          warrantyText: text(`${base}.specs.warrantyText`) || null,
        },
        sources: SpecField.options.flatMap((field) => {
          const key = `${base}.sources.${field}`;
          const url = text(`${key}.sourceUrl`),
            valueText = text(`${key}.valueText`),
            effectiveAt = text(`${key}.effectiveAt`);
          return url || valueText || effectiveAt
            ? [
                {
                  fieldName: field,
                  sourceUrl: url,
                  valueText,
                  sourceKind: text(`${key}.sourceKind`),
                  effectiveAt: effectiveAt || null,
                },
              ]
            : [];
        }),
      };
    }),
  };
}

const NOT_STATED = "Not stated";
type Variant = CatalogueDocument["variants"][number];

/** A variant's correctable values, as readable text in form order. */
function variantValues(variant: Variant): [string, string][] {
  const { claimedRange, warrantyText } = variant.specs;
  return [
    [fieldLabels.name!, variant.name],
    ...specFields.map((spec): [string, string] => [
      spec.label,
      String(variant.specs[spec.key] ?? NOT_STATED),
    ]),
    [
      fieldLabels["specs.claimedRange.km"]!,
      String(claimedRange?.km ?? NOT_STATED),
    ],
    [
      fieldLabels["specs.claimedRange.standard"]!,
      claimedRange?.standard ?? NOT_STATED,
    ],
    [fieldLabels["specs.warrantyText"]!, warrantyText ?? NOT_STATED],
    ...SpecField.options.map((field): [string, string] => {
      const source = variant.sources.find((item) => item.fieldName === field);
      return [
        `${specLabels[field]} citation`,
        source
          ? [
              source.valueText,
              source.sourceUrl,
              source.sourceKind,
              source.effectiveAt ?? "no effective date",
            ].join(" · ")
          : "None",
      ];
    }),
  ];
}

/**
 * What a correction would change. Brand, web addresses and the list of
 * variants are fixed, so variants pair up by slug.
 */
export function documentChanges(
  base: CatalogueDocument,
  next: CatalogueDocument,
): { label: string; before: string; after: string }[] {
  const changes = [
    {
      label: fieldLabels["model.name"]!,
      before: base.model.name,
      after: next.model.name,
    },
    {
      label: fieldLabels["model.vehicleType"]!,
      before: base.model.vehicleType,
      after: next.model.vehicleType,
    },
    ...base.variants.flatMap((variant, index) => {
      const match = next.variants.find((item) => item.slug === variant.slug);
      const after = match ? variantValues(match) : [];
      return variantValues(variant).map(([label, before], position) => ({
        label: `Variant ${index + 1} ${label}`,
        before,
        after: after[position]?.[1] ?? NOT_STATED,
      }));
    }),
  ];
  return changes.filter((change) => change.before !== change.after);
}
