import {
  Button,
  buttonClasses,
  EmptyState,
  ErrorState,
  SelectField,
} from "@evone/ui";
import Link from "next/link";
import { ProductCard } from "@/components/accessories/product-card";
import {
  type AccessoriesResult,
  accessoriesHref,
  accessoryHref,
  loadAccessories,
} from "@/lib/accessories";
import type { SearchParams } from "@/lib/catalogue";
import { sectionFor } from "@/lib/site";
import { sectionMetadata } from "@/lib/site-metadata";

const section = sectionFor("/accessories");
export const metadata = sectionMetadata(section);
export const dynamic = "force-dynamic";

export default async function AccessoriesPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const result = await loadAccessories(await searchParams);

  return (
    <main id="main" tabIndex={-1} className="flex-1">
      <section className="bg-graphite text-paper">
        <div className="mx-auto w-full max-w-content px-4 py-14 sm:px-8 sm:py-20">
          <h1 className="max-w-3xl font-display text-4xl font-semibold text-balance sm:text-5xl">
            {section.title}
          </h1>
          <p className="mt-6 max-w-prose text-lg text-titanium">
            {section.description} {section.availability}
          </p>
        </div>
      </section>

      <div className="mx-auto w-full max-w-content px-4 py-10 sm:px-8 sm:py-14">
        {result.kind === "unavailable" ? (
          <ErrorState
            title="Accessories are unavailable right now"
            action={
              <Link href="/accessories" className={buttonClasses("primary")}>
                Try again
              </Link>
            }
          >
            We could not load accessories. Please try again in a moment.
          </ErrorState>
        ) : result.kind === "invalid-filters" ? (
          <ErrorState
            title="These filters are not valid"
            action={
              <Link href="/accessories" className={buttonClasses("primary")}>
                Clear filters
              </Link>
            }
          >
            The link may be outdated, or that vehicle is no longer listed. Clear
            the filters to see all accessories.
          </ErrorState>
        ) : (
          <Results result={result} />
        )}
      </div>
    </main>
  );
}

function Results({
  result,
}: {
  result: Extract<AccessoriesResult, { kind: "ok" }>;
}) {
  const { products, categories, vehicles, filters, nextCursor } = result;
  const filtered = !!(filters.category || filters.variantId);
  const vehicle = vehicles.find((item) => item.id === filters.variantId);

  return (
    <div className="grid items-start gap-8 lg:grid-cols-[18rem_1fr]">
      {/* A plain GET form: works without JavaScript and keeps filters in the URL. */}
      <form
        action="/accessories"
        aria-labelledby="filters-heading"
        key={`${filters.category}:${filters.variantId}`}
        className="space-y-5"
      >
        <h2 id="filters-heading" className="font-display text-lg font-semibold">
          Filters
        </h2>
        <SelectField
          label="Your vehicle"
          hint="Accessories we know do not fit it are hidden."
          name="variantId"
          defaultValue={filters.variantId ?? ""}
        >
          <option value="">Any vehicle</option>
          {vehicles.map((item) => (
            <option key={item.id} value={item.id}>
              {item.label}
            </option>
          ))}
        </SelectField>
        <SelectField
          label="Category"
          name="category"
          defaultValue={filters.category ?? ""}
        >
          <option value="">All categories</option>
          {categories.map((item) => (
            <option key={item.slug} value={item.slug}>
              {item.name}
            </option>
          ))}
        </SelectField>
        <div className="flex flex-wrap gap-3">
          <Button type="submit">Show accessories</Button>
          {filtered ? (
            <Link href="/accessories" className={buttonClasses("secondary")}>
              Clear
            </Link>
          ) : null}
        </div>
      </form>

      <div className="flex min-w-0 flex-col gap-6">
        <p aria-live="polite" className="text-secondary">
          {products.length === 0
            ? "No accessories to show"
            : `Showing ${products.length} ${products.length === 1 ? "accessory" : "accessories"}${vehicle ? ` for ${vehicle.label}` : ""}${filters.cursor ? " (later page)" : ""}`}
        </p>

        {products.length === 0 ? (
          filters.cursor ? (
            <EmptyState title="No more accessories">
              You have reached the end of the list.
            </EmptyState>
          ) : filtered ? (
            <EmptyState
              title="No accessories match these filters"
              action={
                <Link
                  href="/accessories"
                  className={buttonClasses("secondary")}
                >
                  Clear filters
                </Link>
              }
            >
              Try another category or vehicle.
            </EmptyState>
          ) : (
            <EmptyState title="No accessories have been published yet">
              Chargers, cables and other accessories will appear here once they
              are added.
            </EmptyState>
          )
        ) : (
          <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {products.map((product) => (
              <li key={product.id}>
                <ProductCard
                  product={product}
                  href={accessoryHref(product.slug, filters.variantId)}
                />
              </li>
            ))}
          </ul>
        )}

        {nextCursor || filters.cursor ? (
          <nav aria-label="Pagination" className="flex flex-wrap gap-3">
            {filters.cursor ? (
              <Link
                href={accessoriesHref({ ...filters, cursor: undefined })}
                className={buttonClasses("secondary")}
              >
                Back to first page
              </Link>
            ) : null}
            {nextCursor ? (
              <Link
                href={accessoriesHref({ ...filters, cursor: nextCursor })}
                className={buttonClasses("primary")}
              >
                Next page
              </Link>
            ) : null}
          </nav>
        ) : null}
      </div>
    </div>
  );
}
