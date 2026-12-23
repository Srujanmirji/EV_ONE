import type { BrandSummary } from "@evone/contracts";
import { Button, SelectField, TextField } from "@evone/ui";
import { VEHICLE_TYPE_LABEL } from "@/lib/format";
import { Icon, type IconName } from "./icons";

export interface SearchOptions {
  /** Each list is empty when its API request failed; the search still works. */
  usedBrands: BrandSummary[];
  newBrands: BrandSummary[];
  models: { slug: string; name: string }[];
  categories: { slug: string; name: string }[];
  vehicles: { id: string; label: string }[];
}

export const NO_OPTIONS: SearchOptions = {
  usedBrands: [],
  newBrands: [],
  models: [],
  categories: [],
  vehicles: [],
};

const tab =
  "inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-full px-5 text-sm font-semibold sm:min-w-44 " +
  "has-checked:bg-ink has-checked:text-paper has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ink";

// Literal class strings so Tailwind can see them.
const TABS: { id: string; label: string; icon: IconName }[] = [
  { id: "home-search-used", label: "Buy used EVs", icon: "car" },
  { id: "home-search-new", label: "Explore new EVs", icon: "bolt" },
  { id: "home-search-accessories", label: "Accessories", icon: "bag" },
];

const panel =
  "hidden gap-3 rounded-card bg-paper p-3 shadow-sm sm:grid-cols-2 lg:auto-cols-fr lg:grid-flow-col lg:grid-cols-none lg:items-end";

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
  models,
  categories,
  vehicles,
}: SearchOptions) {
  return (
    <search
      aria-label="Search EVONE"
      className="group/search block rounded-card border border-glass-line bg-paper/60 p-3 shadow-xl backdrop-blur-xl sm:p-5"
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
            <Icon name={item.icon} />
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
        {models.length ? (
          <SelectField id="home-used-model" name="modelSlug" label="Model">
            <option value="">All models</option>
            {models.map((model) => (
              <option key={model.slug} value={model.slug}>
                {model.name}
              </option>
            ))}
          </SelectField>
        ) : null}
        <SelectField id="home-used-price" name="maxPriceInr" label="Budget">
          <option value="">Any budget</option>
          {[
            ["100000", "Under ₹1 lakh"],
            ["500000", "Under ₹5 lakh"],
            ["1000000", "Under ₹10 lakh"],
            ["1500000", "Under ₹15 lakh"],
            ["2500000", "Under ₹25 lakh"],
          ].map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </SelectField>
        <TextField
          id="home-used-city"
          name="city"
          label="Location"
          placeholder="Your city"
          autoComplete="off"
        />
        <Button type="submit" size="lg">
          <Icon name="search" />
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
