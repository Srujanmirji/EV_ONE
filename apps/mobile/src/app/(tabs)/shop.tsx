import { useState } from "react";
import { View } from "react-native";
import { ProductCard } from "../../components/cards";
import { PagedList } from "../../components/states";
import { Chips, styles, T } from "../../components/ui";
import { listProducts } from "../../lib/api";
import { usePaged } from "../../lib/use-load";

export default function AccessoriesScreen() {
  const [category, setCategory] = useState<string>();
  const [variantId, setVariantId] = useState<string>();
  const query = usePaged(
    (cursor) => listProducts({ category, variantId }, cursor),
    `${category}|${variantId}`,
  );
  return (
    <PagedList
      query={query}
      label="Loading accessories"
      emptyTitle="No accessories"
      emptyText="Nothing is published for this choice."
      keyOf={(product) => product.id}
      render={(product) => (
        <ProductCard product={product} variantId={variantId} />
      )}
      header={
        <View style={styles.screenHeader}>
          <T variant="muted">
            Browse only: the app cannot take orders or payments.
          </T>
          <Chips
            label="Category"
            options={
              query.data?.categories.map((c) => [c.slug, c.name] as const) ?? []
            }
            value={category}
            onChange={setCategory}
          />
          <Chips
            label="Your vehicle"
            options={
              query.data?.vehicles.map((v) => [v.id, v.label] as const) ?? []
            }
            value={variantId}
            onChange={setVariantId}
          />
        </View>
      }
    />
  );
}
