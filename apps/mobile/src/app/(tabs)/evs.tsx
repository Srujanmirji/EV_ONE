import type { ModelSummary } from "@evone/contracts";
import { useState } from "react";
import { View } from "react-native";
import { ModelCard } from "../../components/cards";
import { PagedList } from "../../components/states";
import { Chips, ErrorView, styles } from "../../components/ui";
import { listBrands, listModels } from "../../lib/api";
import { VEHICLE_TYPE_LABEL } from "../../lib/shared";
import { useLoad, usePaged } from "../../lib/use-load";

type VehicleType = ModelSummary["vehicleType"];

export default function CatalogueScreen() {
  const [vehicleType, setVehicleType] = useState<VehicleType>();
  const [brandId, setBrandId] = useState<string>();
  const brands = useLoad(listBrands, "brands");
  const query = usePaged(
    (cursor) => listModels({ vehicleType, brandId }, cursor),
    `${vehicleType}|${brandId}`,
  );
  return (
    <PagedList
      query={query}
      label="Loading EV catalogue"
      emptyTitle="No matching models"
      emptyText="Try removing a filter."
      keyOf={(model) => model.id}
      render={(model) => <ModelCard model={model} />}
      header={
        <View style={styles.screenHeader}>
          <Chips
            label="Vehicle type"
            options={
              Object.entries(VEHICLE_TYPE_LABEL) as [VehicleType, string][]
            }
            value={vehicleType}
            onChange={setVehicleType}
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
              options={brands.data?.map((b) => [b.id, b.name] as const) ?? []}
              value={brandId}
              onChange={setBrandId}
            />
          )}
        </View>
      }
    />
  );
}
