import { router, useLocalSearchParams } from "expo-router";
import { Loaded } from "../../../components/states";
import { Badges, Card, Empty, T } from "../../../components/ui";
import { getModel } from "../../../lib/api";
import {
  AVAILABILITY_LABEL,
  specRows,
  VEHICLE_TYPE_LABEL,
} from "../../../lib/shared";
import { useLoad } from "../../../lib/use-load";

export default function ModelScreen() {
  const { brand, model } = useLocalSearchParams<{
    brand: string;
    model: string;
  }>();
  const query = useLoad(() => getModel(brand, model), `${brand}/${model}`);

  return (
    <Loaded query={query} label="Loading model">
      {(data) => (
        <>
          <T variant="small">{data.brand.name}</T>
          <T variant="h1">{data.name}</T>
          <Badges
            items={[
              VEHICLE_TYPE_LABEL[data.vehicleType],
              AVAILABILITY_LABEL[data.availability],
            ]}
            demo={data.isDemo}
          />
          {data.variants.length === 0 ? (
            <Empty title="No variants yet">
              Specifications are not published for this model.
            </Empty>
          ) : (
            data.variants.map((variant) => {
              const stated = specRows(variant.specs, [])
                .filter((row) => row.value !== null)
                .map((row) => `${row.label}: ${row.value}`);
              return (
                <Card
                  key={variant.id}
                  label={`${variant.name}. ${stated.join(". ")}. Opens specifications and sources`}
                  onPress={() =>
                    router.push({
                      pathname: "/variants/[id]",
                      params: { id: variant.id },
                    })
                  }
                >
                  <T variant="h2">{variant.name}</T>
                  {variant.isDemo ? <Badges items={[]} demo /> : null}
                  <T variant="small">
                    {stated.join("\n") || "Specifications not stated"}
                  </T>
                  <T variant="label">Specifications and sources</T>
                </Card>
              );
            })
          )}
        </>
      )}
    </Loaded>
  );
}
