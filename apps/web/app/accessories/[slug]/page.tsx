import { publicProductPhotoPath } from "@evone/contracts";
import {
  Button,
  buttonClasses,
  ErrorState,
  Gallery,
  SelectField,
} from "@evone/ui";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AddToCart } from "@/components/cart/cart";
import { cartEnabled } from "@/lib/cart/config";
import { checkoutEnabled } from "@/lib/checkout/config";
import { FitVerdict } from "@/components/accessories/fit-verdict";
import { accessoriesHref, accessoryHref } from "@/lib/accessories";
import type { SearchParams } from "@/lib/catalogue";
import { formatInrFromPaise } from "@/lib/format";
import { sectionFor } from "@/lib/site";
import { recordRobots, sectionMetadata } from "@/lib/site-metadata";
import { readProduct } from "./product";

type Props = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<SearchParams>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const result = await readProduct(slug);
  const section = sectionFor("/accessories");
  if (result.kind !== "ok")
    return { ...sectionMetadata(section), robots: recordRobots(true) };
  return {
    ...sectionMetadata({
      ...section,
      title: result.product.name,
      description: result.product.description.slice(0, 160),
    }),
    alternates: { canonical: accessoryHref(slug) },
    robots: recordRobots(result.product.isDemo),
  };
}

export default async function AccessoryPage({ params, searchParams }: Props) {
  const { slug } = await params;
  const raw = (await searchParams).variantId;
  const requested = (Array.isArray(raw) ? raw[0] : raw) || undefined;
  const result = await readProduct(slug, requested);
  if (result.kind === "not-found") notFound();
  if (result.kind === "unavailable")
    return (
      <main
        id="main"
        tabIndex={-1}
        className="mx-auto w-full max-w-content flex-1 px-4 py-14 sm:px-8"
      >
        <h1 className="sr-only">EV accessory</h1>
        <ErrorState
          title="This accessory is unavailable right now"
          action={
            <Link
              href={accessoryHref(
                slug,
                requested && encodeURIComponent(requested),
              )}
              className={buttonClasses("primary")}
            >
              Try again
            </Link>
          }
        >
          We could not load this accessory. Please try again in a moment.
        </ErrorState>
      </main>
    );

  const { product, variantId, unknownVehicle } = result;
  const vehicle = product.vehicles.find((item) => item.id === variantId);
  const images = product.photos.flatMap(({ id, previewPath, alt }) =>
    previewPath === publicProductPhotoPath(product.slug, id)
      ? [{ src: previewPath, alt }]
      : [],
  );

  return (
    <main
      id="main"
      tabIndex={-1}
      className="mx-auto w-full max-w-content flex-1 px-4 py-8 sm:px-8 sm:py-12"
    >
      <Link
        href={accessoriesHref({ variantId })}
        className="inline-flex min-h-11 items-center text-secondary underline underline-offset-4"
      >
        All accessories
      </Link>
      <div className="mt-6 grid items-start gap-10 lg:grid-cols-[1fr_24rem]">
        <div className="min-w-0">
          <p className="text-secondary">{product.category.name}</p>
          <h1 className="mt-2 font-display text-3xl font-semibold text-balance break-words sm:text-4xl">
            {product.name}
          </h1>
          {product.isDemo ? (
            <p className="mt-4 text-sm">
              <span className="rounded-full bg-ink px-3 py-1 font-semibold text-paper">
                Demo data
              </span>
            </p>
          ) : null}
          <p className="mt-6 font-display text-3xl font-semibold tabular-nums">
            {formatInrFromPaise(product.pricePaise)}
          </p>
          <p className="mt-1 text-secondary">
            {product.inStock ? "In stock" : "Out of stock"}
            {checkoutEnabled() ? null : " · Nothing can be ordered yet."}
          </p>
          {product.inStock && cartEnabled() ? (
            <AddToCart productId={product.id} />
          ) : null}
          <div className="mt-8">
            <Gallery
              images={images}
              label={`Photos of ${product.name}`}
              emptyText="Photos are unavailable online."
            />
          </div>
          <p className="mt-8 max-w-prose break-words whitespace-pre-line">
            {product.description}
          </p>
        </div>

        <section
          aria-labelledby="checker-heading"
          className="space-y-5 rounded-card border border-line p-6"
        >
          <h2
            id="checker-heading"
            className="font-display text-xl font-semibold"
          >
            Does it fit my EV?
          </h2>
          {/* A plain GET form: works without JavaScript, and the answer is shareable. */}
          <form
            action={accessoryHref(slug)}
            key={variantId ?? "none"}
            className="space-y-4"
          >
            <SelectField
              label="Your vehicle"
              hint="Choose the exact variant. Fit can differ between variants."
              name="variantId"
              required
              defaultValue={variantId ?? ""}
            >
              <option value="">Choose a vehicle</option>
              {product.vehicles.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </SelectField>
            <Button type="submit">Check fit</Button>
          </form>
          {product.fit ? (
            <FitVerdict fit={product.fit} vehicle={vehicle?.label} />
          ) : unknownVehicle ? (
            <p role="status" className="text-sm text-secondary">
              The vehicle in this link is no longer listed. Choose your vehicle
              again.
            </p>
          ) : null}
        </section>
      </div>
    </main>
  );
}
