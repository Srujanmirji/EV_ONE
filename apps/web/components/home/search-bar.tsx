import type { BrandSummary } from "@evone/contracts";
import { Button, SelectField, TextField } from "@evone/ui";
import { VEHICLE_TYPE_LABEL } from "@/lib/format";

export interface SearchOptions {
  /** Each list is empty when its API request failed; the search still works. */
  usedBrands: BrandSummary[];
  newBrands: BrandSummary[];
  categories: { slug: string; name: string }[];
  vehicles: { id: string; label: string }[];
}

export const NO_OPTIONS: SearchOptions = {
  usedBrands: [],
  newBrands: [],
  categories: [],
  vehicles: [],
};

const tab =
  "inline-flex min-h-11 cursor-pointer items-center rounded-full px-4 text-sm font-semibold " +
  "has-checked:bg-ink has-checked:text-paper has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ink";

// Literal class strings so Tailwind can see them.
const TABS = [
  { id: "home-search-used", label: "Used EVs" },
  { id: "home-search-new", label: "New EVs" },
  { id: "home-search-accessories", label: "Accessories" },
];

const panel =
  "hidden gap-4 sm:grid-cols-2 lg:auto-cols-fr lg:grid-flow-col lg:grid-cols-none lg:items-end";

function VehicleType({ id }: { id: string }) {
  return (
    <SelectField id={id} name="vehicleType" label="Vehicle type">
      <option value="">All types</option>
      {Object.entries(VEHICLE_TYPE_LABEL).map(([value, label]) => (
        <option key={value} value={value}>
          {label}
        </option>
      ))}
    </SelectField>
  );
}

/**
 * Three plain GET forms to the existing filter pages. Native radios switch
 * between them with CSS only, so it works (and arrows work) without JavaScript.
 * Field names must stay ones the target page parses (see home.test.tsx).
 */
export function HomeSearch({
  usedBrands,
  newBrands,
  categories,
  vehicles,
}: SearchOptions) {
  return (
    <search
      aria-label="Search EVONE"
      className="group/search block rounded-card border border-glass-line bg-paper/75 p-4 backdrop-blur-xl sm:p-6"
    >
      <fieldset className="flex flex-wrap gap-2">
        <legend className="sr-only">What to search</legend>
        {TABS.map((item, index) => (
          <label key={item.id} className={tab}>
            <input
              type="radio"
              name="home-search-scope"
              id={item.id}
              defaultChecked={index === 0}
              className="sr-only"
            />
            {item.label}
          </label>
        ))}
      </fieldset>

      <form
        action="/used-evs"
        className={`${panel} mt-4 group-has-[#home-search-used:checked]/search:grid`}
      >
        {usedBrands.length ? (
          <SelectField id="home-used-brand" name="brandSlug" label="Brand">
            <option value="">All brands</option>
            {usedBrands.map((brand) => (
              <option key={brand.id} value={brand.slug}>
                {brand.name}
              </option>
            ))}
          </SelectField>
        ) : null}
        <VehicleType id="home-used-type" />
        <TextField
          id="home-used-city"
          name="city"
          label="City"
          placeholder="Exact name, e.g. Pune"
          autoComplete="off"
        />
        <TextField
          id="home-used-price"
          name="maxPriceInr"
          label="Max price (₹)"
          inputMode="numeric"
          pattern="[1-9][0-9]{0,14}"
          title="Whole rupees, digits only"
          autoComplete="off"
        />
        <Button type="submit" size="lg">
          Search used EVs
        </Button>
      </form>

      <form
        action="/evs"
        className={`${panel} mt-4 group-has-[#home-search-new:checked]/search:grid`}
      >
        {newBrands.length ? (
          <SelectField id="home-new-brand" name="brandId" label="Brand">
            <option value="">All brands</option>
            {newBrands.map((brand) => (
              <option key={brand.id} value={brand.id}>
                {brand.name}
              </option>
            ))}
          </SelectField>
        ) : null}
        <VehicleType id="home-new-type" />
        <Button type="submit" size="lg">
          Search new EVs
        </Button>
      </form>

      <form
        action="/accessories"
        className={`${panel} mt-4 group-has-[#home-search-accessories:checked]/search:grid`}
      >
        {vehicles.length ? (
          <SelectField
            id="home-accessory-vehicle"
            name="variantId"
            label="Your vehicle"
          >
            <option value="">Any vehicle</option>
            {vehicles.map((vehicle) => (
              <option key={vehicle.id} value={vehicle.id}>
                {vehicle.label}
              </option>
            ))}
          </SelectField>
        ) : null}
        {categories.length ? (
          <SelectField
            id="home-accessory-category"
            name="category"
            label="Category"
          >
            <option value="">All categories</option>
            {categories.map((category) => (
              <option key={category.slug} value={category.slug}>
                {category.name}
              </option>
            ))}
          </SelectField>
        ) : null}
        <Button type="submit" size="lg">
          Search accessories
        </Button>
      </form>
    </search>
  );
}
