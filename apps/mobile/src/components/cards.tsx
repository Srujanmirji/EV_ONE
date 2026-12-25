import type {
  ModelSummary,
  PublicArticleSummary,
  PublicListingSummary,
  PublicProductListResponse,
} from "@evone/contracts";
import { router } from "expo-router";
import { ARTICLE_CATEGORY_LABEL } from "../lib/api";
import {
  AVAILABILITY_LABEL,
  formatInrFromPaise,
  formatKilometres,
  formatOwnership,
  formatReviewDate,
  formatSpan,
  SELLER_TYPE_LABEL,
  VEHICLE_TYPE_LABEL,
} from "../lib/shared";
import { Badges, Card, T } from "./ui";

export type Product = PublicProductListResponse["data"]["products"][number];

export function ListingCard({ listing }: { listing: PublicListingSummary }) {
  const { brand, model, variant } = listing.vehicle;
  const name = `${model.name} ${variant.name}`;
  const price = formatInrFromPaise(listing.askingPricePaise);
  const facts = `${formatKilometres(listing.odometerKm)} · ${formatOwnership(listing.ownershipCount)}`;
  return (
    <Card
      label={`${listing.year} ${brand.name} ${name}, ${price}, ${facts}, ${listing.city}, enquiry only${listing.isDemo ? ", demo data" : ""}`}
      onPress={() =>
        router.push({
          pathname: "/used-evs/[slug]",
          params: { slug: listing.slug },
        })
      }
    >
      <T variant="small">
        {brand.name} · {listing.year} · {listing.city}
      </T>
      <T variant="h2">{name}</T>
      <Badges
        items={[
          VEHICLE_TYPE_LABEL[model.vehicleType],
          SELLER_TYPE_LABEL[listing.sellerType],
        ]}
        demo={listing.isDemo}
      />
      <T variant="price">{price}</T>
      <T variant="small">{facts} · Asking price · Enquiry only</T>
    </Card>
  );
}

export function ModelCard({ model }: { model: ModelSummary }) {
  const { batteryKwh, claimedRanges } = model.specSummary;
  const battery = batteryKwh
    ? formatSpan(batteryKwh.min, batteryKwh.max, "kWh")
    : "Not stated";
  // Ranges from different test standards are never merged.
  const range = claimedRanges.length
    ? claimedRanges
        .map(
          (r) =>
            `${formatSpan(r.minKm, r.maxKm, "km")} (${r.standard === "OEM_UNSPECIFIED" ? "maker claim" : r.standard})`,
        )
        .join(", ")
    : "Not stated";
  return (
    <Card
      label={`${model.brand.name} ${model.name}, battery ${battery}, claimed range ${range}${model.isDemo ? ", demo data" : ""}`}
      onPress={() =>
        router.push({
          pathname: "/evs/[brand]/[model]",
          params: { brand: model.brand.slug, model: model.slug },
        })
      }
    >
      <T variant="small">{model.brand.name}</T>
      <T variant="h2">{model.name}</T>
      <Badges
        items={[
          VEHICLE_TYPE_LABEL[model.vehicleType],
          AVAILABILITY_LABEL[model.availability],
        ]}
        demo={model.isDemo}
      />
      <T variant="small">Battery: {battery}</T>
      <T variant="small">Claimed range: {range}</T>
    </Card>
  );
}

export function ProductCard({
  product,
  variantId,
}: {
  product: Product;
  variantId?: string;
}) {
  const price = formatInrFromPaise(product.pricePaise);
  const stock = product.inStock ? "In stock" : "Out of stock";
  const fit =
    product.fit === "CONFIRMED"
      ? "Confirmed to fit your vehicle"
      : product.fit
        ? "Fit not checked for your vehicle"
        : null;
  return (
    <Card
      label={`${product.name}, ${price}, ${stock}${fit ? `, ${fit}` : ""}${product.isDemo ? ", demo data" : ""}`}
      onPress={() =>
        router.push({
          pathname: "/accessories/[slug]",
          params: { slug: product.slug, ...(variantId ? { variantId } : {}) },
        })
      }
    >
      <T variant="small">{product.category}</T>
      <T variant="h2">{product.name}</T>
      <Badges items={fit ? [fit] : []} demo={product.isDemo} />
      <T variant="price">{price}</T>
      <T variant="small">{stock}</T>
    </Card>
  );
}

export function ArticleCard({ article }: { article: PublicArticleSummary }) {
  const meta = `${ARTICLE_CATEGORY_LABEL[article.category]} · ${article.byline} · ${formatReviewDate(article.publishedAt)}`;
  return (
    <Card
      label={`${article.title}, ${meta}${article.isDemo ? ", demo data" : ""}`}
      onPress={() =>
        router.push({
          pathname: "/news/[slug]",
          params: { slug: article.slug },
        })
      }
    >
      <T variant="h2">{article.title}</T>
      <T variant="muted">{article.summary}</T>
      {article.isDemo ? <Badges items={[]} demo /> : null}
      <T variant="small">{meta}</T>
    </Card>
  );
}
