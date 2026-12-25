import { useLocalSearchParams } from "expo-router";
import { Linking } from "react-native";
import { Loaded } from "../../components/states";
import { Badges, Card, T, TextLink } from "../../components/ui";
import { getVariant } from "../../lib/api";
import {
  formatReviewDate,
  SOURCE_KIND_LABEL,
  specRows,
} from "../../lib/shared";
import { useLoad } from "../../lib/use-load";

export default function VariantScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const query = useLoad(() => getVariant(id), id);

  return (
    <Loaded query={query} label="Loading specifications">
      {(variant) => (
        <>
          <T variant="small">{variant.model.brand.name}</T>
          <T variant="h1">
            {variant.model.name} {variant.name}
          </T>
          {variant.isDemo ? <Badges items={[]} demo /> : null}
          {specRows(variant.specs, variant.sources).map((row) => (
            <Card key={row.field}>
              <T variant="label">{row.label}</T>
              <T variant={row.value === null ? "muted" : "h2"}>
                {row.value ?? "Not stated"}
              </T>
              {row.note ? (
                <T variant="small">Test standard: {row.note}</T>
              ) : null}
              {row.sources.map((source) => (
                <TextLink
                  key={`${source.sourceUrl}-${source.reviewedAt}`}
                  label={`Source: ${SOURCE_KIND_LABEL[source.sourceKind]}, checked ${formatReviewDate(source.reviewedAt)}`}
                  onPress={() => void Linking.openURL(source.sourceUrl)}
                />
              ))}
            </Card>
          ))}
        </>
      )}
    </Loaded>
  );
}
