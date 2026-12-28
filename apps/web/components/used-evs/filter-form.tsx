import type { BrandSummary } from "@evone/contracts";
import { Button, buttonClasses, SelectField, TextField } from "@evone/ui";
import Link from "next/link";
import {
  LISTING_SORT_LABEL,
  SELLER_TYPE_LABEL,
  VEHICLE_TYPE_LABEL,
} from "@/lib/format";
import {
  type UsedEvFilters,
  type UsedEvModel,
  usedEvsHref,
} from "@/lib/used-evs";
import { BrandModelFields } from "./brand-model-fields";

/** A URL may carry a bound in paise that is not whole rupees; keep it. */
const rupees = (inr?: string, paise?: string) =>
  inr ??
  (paise
    ? `${paise.slice(0, -2) || "0"}.${paise.slice(-2).padStart(2, "0")}`
    : "");

/**
 * Plain GET form wrapped in a <search> landmark: filters and sort persist in
 * the URL (shareable, back-button safe) and work without client JavaScript.
 * Submitting resets cursor pagination to page 1.
 */
export function UsedEvFilterForm({
  brands,
  models,
  filters,
  idPrefix,
}: {
  brands: BrandSummary[];
  models: UsedEvModel[];
  filters: UsedEvFilters;
  idPrefix: string;
}) {
  return (
    <search
      aria-label={
        idPrefix === "desktop"
          ? "Desktop listing filters"
          : idPrefix === "mobile"
            ? "Mobile listing filters"
            : "Listing filters"
      }
    >
      {/* Remount on filter change: a link would otherwise leave old values typed. */}
      <form
        key={usedEvsHref({ ...filters, cursor: undefined })}
        action="/used-evs"
        method="get"
        className="flex flex-col gap-5"
      >
        <SelectField
          id={`${idPrefix}-sort`}
          name="sort"
          label="Sort by"
          defaultValue={filters.sort}
        >
          {Object.entries(LISTING_SORT_LABEL).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </SelectField>

        <BrandModelFields
          brands={brands}
          models={models}
          brandSlug={filters.brandSlug}
          modelSlug={filters.modelSlug}
          idPrefix={idPrefix}
        />

        <SelectField
          id={`${idPrefix}-type`}
          name="vehicleType"
          label="Vehicle type"
          defaultValue={filters.vehicleType ?? ""}
        >
          <option value="">All types</option>
          {Object.entries(VEHICLE_TYPE_LABEL).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </SelectField>

        <SelectField
          id={`${idPrefix}-seller`}
          name="sellerType"
          label="Seller type"
          defaultValue={filters.sellerType ?? ""}
        >
          <option value="">All sellers</option>
          {Object.entries(SELLER_TYPE_LABEL).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </SelectField>

        <TextField
          id={`${idPrefix}-city`}
          name="city"
          label="City"
          hint="Exact city name, e.g. Bengaluru or Pune."
          defaultValue={filters.city ?? ""}
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
        />

        <TextField
          id={`${idPrefix}-min-price`}
          name="minPriceInr"
          label="Min price (₹)"
          hint="Whole rupees, e.g. 500000."
          inputMode="numeric"
          defaultValue={rupees(filters.minPriceInr, filters.minPricePaise)}
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
        />

        <TextField
          id={`${idPrefix}-max-price`}
          name="maxPriceInr"
          label="Max price (₹)"
          hint="Whole rupees, e.g. 950000."
          inputMode="numeric"
          defaultValue={rupees(filters.maxPriceInr, filters.maxPricePaise)}
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
        />

        <TextField
          id={`${idPrefix}-min-year`}
          name="minYear"
          label="Min model year"
          inputMode="numeric"
          defaultValue={filters.minYear?.toString() ?? ""}
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
        />

        <TextField
          id={`${idPrefix}-max-year`}
          name="maxYear"
          label="Max model year"
          inputMode="numeric"
          defaultValue={filters.maxYear?.toString() ?? ""}
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
        />

        <TextField
          id={`${idPrefix}-max-odo`}
          name="maxOdometerKm"
          label="Max kilometres"
          inputMode="numeric"
          defaultValue={filters.maxOdometerKm?.toString() ?? ""}
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
        />

        <div className="flex flex-wrap gap-3">
          <Button type="submit">Apply filters</Button>
          <Link href="/used-evs" className={buttonClasses("secondary")}>
            Clear
          </Link>
        </div>
      </form>
    </search>
  );
}
