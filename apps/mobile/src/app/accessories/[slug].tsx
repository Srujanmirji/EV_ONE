import { useLocalSearchParams } from "expo-router";
import { Image, useWindowDimensions } from "react-native";
import { Loaded } from "../../components/states";
import { Badges, Card, T } from "../../components/ui";
import { apiOrigin, getProduct } from "../../lib/api";
import { formatInrFromPaise } from "../../lib/shared";
import { radius } from "../../lib/theme";
import { useLoad } from "../../lib/use-load";

const FIT = {
  CONFIRMED: "Confirmed to fit your vehicle",
  UNCONFIRMED: "Fit not confirmed for your vehicle",
  INCOMPATIBLE: "Does not fit your vehicle",
};

export default function AccessoryScreen() {
  const { slug, variantId } = useLocalSearchParams<{
    slug: string;
    variantId?: string;
  }>();
  const query = useLoad(
    () => getProduct(slug, variantId),
    `${slug}|${variantId}`,
  );
  const width = useWindowDimensions().width - 32;

  return (
    <Loaded query={query} label="Loading accessory">
      {(product) => (
        <>
          <T variant="small">{product.category.name}</T>
          <T variant="h1">{product.name}</T>
          <Badges
            items={product.fit ? [FIT[product.fit]] : []}
            demo={product.isDemo}
          />
          {product.photos.map((photo) =>
            photo.previewPath?.startsWith("/api/v1/products/") ? (
              <Image
                key={photo.id}
                accessible
                accessibilityLabel={photo.alt}
                source={{ uri: `${apiOrigin()}${photo.previewPath}` }}
                style={{ width, height: width, borderRadius: radius.card }}
              />
            ) : null,
          )}
          <Card>
            <T variant="price">{formatInrFromPaise(product.pricePaise)}</T>
            <T variant="small">
              {product.inStock ? "In stock" : "Out of stock"} · Ordering is not
              available in the app.
            </T>
          </Card>
          <T>{product.description}</T>
          {product.vehicles.length ? (
            <Card>
              <T variant="h2">Confirmed to fit</T>
              {product.vehicles.map((vehicle) => (
                <T key={vehicle.id}>{vehicle.label}</T>
              ))}
            </Card>
          ) : null}
        </>
      )}
    </Loaded>
  );
}
