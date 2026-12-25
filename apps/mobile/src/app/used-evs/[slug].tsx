import { publicListingPreviewPath } from "@evone/contracts";
import { router, useLocalSearchParams } from "expo-router";
import { Image, ScrollView, useWindowDimensions, View } from "react-native";
import { Loaded } from "../../components/states";
import { Badges, Button, Card, Fact, styles, T } from "../../components/ui";
import { apiOrigin, getListing } from "../../lib/api";
import {
  formatInrFromPaise,
  formatKilometres,
  formatOwnership,
  formatReviewDate,
  SELLER_TYPE_LABEL,
  specRows,
  VEHICLE_TYPE_LABEL,
} from "../../lib/shared";
import { radius } from "../../lib/theme";
import { useLoad } from "../../lib/use-load";

export default function UsedEvScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const query = useLoad(() => getListing(slug), slug);
  const width = useWindowDimensions().width - 32;

  return (
    <Loaded query={query} label="Loading listing">
      {(listing) => {
        const { brand, model, variant } = listing.vehicle;
        // Only the API's own preview path is ever requested.
        const photos = listing.media.filter(
          (photo) =>
            photo.previewPath ===
            publicListingPreviewPath(listing.slug, photo.id),
        );
        return (
          <>
            <T variant="small">
              {brand.name} · {listing.city}
            </T>
            <T variant="h1">
              {listing.year} {model.name} {variant.name}
            </T>
            <Badges
              items={[VEHICLE_TYPE_LABEL[model.vehicleType], "Enquiry only"]}
              demo={listing.isDemo}
            />
            {photos.length ? (
              <ScrollView horizontal pagingEnabled>
                {photos.map((photo) => (
                  <Image
                    key={photo.id}
                    accessible
                    accessibilityLabel={photo.alt}
                    source={{ uri: `${apiOrigin()}${photo.previewPath}` }}
                    style={{
                      width,
                      height: width * 0.66,
                      borderRadius: radius.card,
                    }}
                  />
                ))}
              </ScrollView>
            ) : (
              <T variant="muted">Photos are unavailable.</T>
            )}

            <Card>
              <T variant="small">Asking price</T>
              <T variant="price">
                {formatInrFromPaise(listing.askingPricePaise)}
              </T>
              <T variant="small">Vehicle sale is arranged off-platform.</T>
              <T variant="small">Seller-declared vehicle details</T>
              <View style={styles.wrap}>
                <Fact name="Model year" value={String(listing.year)} />
                <Fact
                  name="Driven"
                  value={formatKilometres(listing.odometerKm)}
                />
                <Fact
                  name="Ownership"
                  value={formatOwnership(listing.ownershipCount)}
                />
                <Fact
                  name="Seller"
                  value={SELLER_TYPE_LABEL[listing.sellerType]}
                />
              </View>
              <T variant="small">
                Published {formatReviewDate(listing.publishedAt)}
              </T>
              <Button
                label="Estimate running costs"
                secondary
                onPress={() => router.push("/calculator")}
              />
            </Card>

            <Card>
              <T variant="h2">Contact & enquiry</T>
              <T variant="muted">
                The app has no sign-in yet, so it cannot send enquiries. Use the
                EVONE website to contact this seller.
              </T>
            </Card>

            <T variant="h2">Condition & seller notes</T>
            <Card>
              <T>{listing.conditionNotes || "Not stated"}</T>
              <T variant="small">Seller-declared condition.</T>
            </Card>

            {listing.badges.map((badge) => (
              <Card key={`${badge.issuer}:${badge.inspectedOn}`}>
                <T variant="h2">Battery inspected</T>
                <Fact name="Inspected by" value={badge.issuer} />
                <Fact name="Method" value={badge.method} />
                <Fact
                  name="Inspected on"
                  value={formatReviewDate(badge.inspectedOn)}
                />
                <Fact
                  name="Valid until"
                  value={formatReviewDate(badge.expiresAt)}
                />
                <T variant="small">
                  This reflects the battery on the inspection date. It is not a
                  warranty from EVONE.
                </T>
              </Card>
            ))}

            <T variant="h2">Catalogue specifications</T>
            <T variant="small">
              Figures describe the variant as sold. Actual range and battery
              condition depend on age, usage and maintenance.
            </T>
            <Card>
              {specRows(variant.specs, listing.sources).map((row) => (
                <Fact
                  key={row.field}
                  name={row.label}
                  value={
                    row.value === null
                      ? "Not stated"
                      : row.note
                        ? `${row.value} (${row.note})`
                        : row.value
                  }
                />
              ))}
              <Button
                label="See specification sources"
                secondary
                onPress={() =>
                  router.push({
                    pathname: "/variants/[id]",
                    params: { id: variant.id },
                  })
                }
              />
            </Card>
          </>
        );
      }}
    </Loaded>
  );
}
