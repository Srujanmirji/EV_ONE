import type { PublicListingSort } from "@evone/contracts";
import { useState } from "react";
import { View } from "react-native";
import { ListingCard } from "../../components/cards";
import { PagedList } from "../../components/states";
import {
  Button,
  Chips,
  ErrorView,
  Field,
  styles,
  T,
} from "../../components/ui";
import { listBrands, listListings, type ListingFilters } from "../../lib/api";
import { LISTING_SORT_LABEL, VEHICLE_TYPE_LABEL } from "../../lib/shared";
import { useLoad, usePaged } from "../../lib/use-load";

type Entries<K extends string> = [K, string][];
type VehicleType = NonNullable<ListingFilters["vehicleType"]>;

export default function UsedEvsScreen() {
  const [filters, setFilters] = useState<ListingFilters>({});
  const [city, setCity] = useState("");
  const [maxInr, setMaxInr] = useState("");
  const [priceError, setPriceError] = useState<string>();
  const brands = useLoad(listBrands, "brands");
  const query = usePaged(
    (cursor) => listListings(filters, cursor),
    JSON.stringify(filters),
  );

  const apply = () => {
    const price = maxInr.trim();
    if (price && !/^[1-9]\d{0,14}$/.test(price))
      return setPriceError("Enter whole rupees, without commas.");
    setPriceError(undefined);
    setFilters({
      ...filters,
      city: city.trim() || undefined,
      maxPricePaise: price ? `${BigInt(price) * 100n}` : undefined,
    });
  };

  return (
    <PagedList
      query={query}
      label="Loading used EVs"
      emptyTitle="No matching used EVs"
      emptyText="Try removing a filter."
      keyOf={(listing) => listing.id}
      render={(listing) => <ListingCard listing={listing} />}
      header={
        <View style={styles.screenHeader}>
          <T variant="muted">
            Enquiry only: the sale happens between you and the seller.
          </T>
          <Chips
            label="Vehicle type"
            options={Object.entries(VEHICLE_TYPE_LABEL) as Entries<VehicleType>}
            value={filters.vehicleType}
            onChange={(vehicleType) => setFilters({ ...filters, vehicleType })}
          />
          {brands.error ? (
            <ErrorView
              failure={{
                ...brands.error,
                message: "The brand filter could not load.",
              }}
              onRetry={brands.reload}
            />
          ) : (
            <Chips
              label="Brand"
              options={brands.data?.map((b) => [b.slug, b.name] as const) ?? []}
              value={filters.brandSlug}
              onChange={(brandSlug) => setFilters({ ...filters, brandSlug })}
            />
          )}
          <Chips
            label="Sort"
            options={
              Object.entries(LISTING_SORT_LABEL) as Entries<PublicListingSort>
            }
            value={filters.sort ?? "PRICE_ASC"}
            onChange={(sort) => setFilters({ ...filters, sort })}
          />
          <Field
            label="City"
            value={city}
            onChangeText={setCity}
            onSubmitEditing={apply}
            maxLength={120}
          />
          <Field
            label="Maximum price (₹)"
            value={maxInr}
            onChangeText={setMaxInr}
            onSubmitEditing={apply}
            keyboardType="number-pad"
            error={priceError}
          />
          <Button label="Apply filters" onPress={apply} secondary />
        </View>
      }
    />
  );
}
