"use client";

import type { BrandSummary } from "@evone/contracts";
import { SelectField } from "@evone/ui";
import { useState } from "react";
import type { UsedEvModel } from "@/lib/used-evs";

/**
 * Brand and model selects. The server only sends the applied brand's models, so
 * picking another brand disables the model until the form is submitted.
 */
export function BrandModelFields({
  brands,
  models,
  brandSlug = "",
  modelSlug = "",
  idPrefix,
}: {
  brands: BrandSummary[];
  models: UsedEvModel[];
  brandSlug?: string;
  modelSlug?: string;
  idPrefix: string;
}) {
  const [brand, setBrand] = useState(brandSlug);
  const applied = brand === brandSlug;
  const options = applied ? [...models] : [];
  // A linked model that is not in the list must still be visible and clearable.
  if (applied && modelSlug && !options.some((m) => m.slug === modelSlug)) {
    options.push({ slug: modelSlug, name: modelSlug });
  }

  return (
    <>
      <SelectField
        id={`${idPrefix}-brand`}
        name="brandSlug"
        label="Brand"
        value={brand}
        onChange={(event) => setBrand(event.target.value)}
      >
        <option value="">All brands</option>
        {brands.map((b) => (
          <option key={b.id} value={b.slug}>
            {b.name}
          </option>
        ))}
      </SelectField>

      <SelectField
        key={brand}
        id={`${idPrefix}-model`}
        name="modelSlug"
        label="Model"
        hint={
          options.length
            ? undefined
            : "Choose a brand and apply to pick a model."
        }
        defaultValue={applied ? modelSlug : ""}
        disabled={options.length === 0}
      >
        <option value="">All models</option>
        {options.map((m) => (
          <option key={m.slug} value={m.slug}>
            {m.name}
          </option>
        ))}
      </SelectField>
    </>
  );
}
