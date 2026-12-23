import { buttonClasses, EmptyState, ErrorState } from "@evone/ui";
import Link from "next/link";
import { ProductCard } from "@/components/accessories/product-card";
import { articleDate } from "@/components/articles/article-content";
import { ModelCard } from "@/components/catalogue/model-card";
import { ListingCard } from "@/components/used-evs/listing-card";
import { accessoryHref, type AccessoriesResult } from "@/lib/accessories";
import { articleHref, categoryLabels, type loadArticles } from "@/lib/articles";
import type { loadCatalogue } from "@/lib/catalogue";
import type { UsedEvsResult } from "@/lib/used-evs";

const PREVIEW_COUNT = 3;
const grid = "grid gap-4 md:grid-cols-2 lg:grid-cols-3";

export function PreviewSection({
  id,
  title,
  href,
  linkLabel,
  children,
}: {
  id: string;
  title: string;
  href: string;
  linkLabel: string;
  children: React.ReactNode;
}) {
  return (
    <section
      aria-labelledby={id}
      className="mx-auto w-full max-w-content px-4 py-10 sm:px-8 sm:py-16"
    >
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h2 id={id} className="font-display text-3xl font-semibold">
          {title}
        </h2>
        <Link href={href} className={buttonClasses("secondary")}>
          {linkLabel}
        </Link>
      </div>
      <div className="mt-8">{children}</div>
    </section>
  );
}

function Unavailable({ what }: { what: string }) {
  return (
    <ErrorState
      headingLevel={3}
      title={`${what} could not be loaded`}
      action={
        // A full reload: a same-URL <Link> would not refetch.
        // eslint-disable-next-line @next/next/no-html-link-for-pages
        <a href="/" className={buttonClasses("primary")}>
          Try again
        </a>
      }
    >
      The rest of the page still works. Please try again in a moment.
    </ErrorState>
  );
}

export function UsedPreview({ result }: { result: UsedEvsResult }) {
  if (result.kind !== "ok") return <Unavailable what="Used listings" />;
  if (!result.listings.length)
    return (
      <EmptyState headingLevel={3} title="No used listings yet">
        Used EVs appear here once a moderator approves a seller&apos;s listing.
      </EmptyState>
    );
  return (
    <ul className={grid}>
      {result.listings.slice(0, PREVIEW_COUNT).map((listing) => (
        <li key={listing.id}>
          <ListingCard listing={listing} heading="h3" />
        </li>
      ))}
    </ul>
  );
}

export function CataloguePreview({
  result,
}: {
  result: Awaited<ReturnType<typeof loadCatalogue>>;
}) {
  if (result.kind !== "ok") return <Unavailable what="The catalogue" />;
  const models = result.models
    .filter((model) => model.availability !== "DISCONTINUED")
    .slice(0, PREVIEW_COUNT);
  if (!models.length)
    return (
      <EmptyState headingLevel={3} title="No models yet">
        Models appear here once their specifications are sourced and reviewed.
      </EmptyState>
    );
  return (
    <ul className={grid}>
      {models.map((model) => (
        <li key={model.id}>
          <ModelCard model={model} heading="h3" />
        </li>
      ))}
    </ul>
  );
}

export function AccessoriesPreview({ result }: { result: AccessoriesResult }) {
  if (result.kind !== "ok") return <Unavailable what="Accessories" />;
  if (!result.products.length)
    return (
      <EmptyState headingLevel={3} title="No accessories yet">
        Chargers, cables and other accessories appear here once they are added.
      </EmptyState>
    );
  return (
    <ul className={grid}>
      {result.products.slice(0, PREVIEW_COUNT).map((product) => (
        <li key={product.id}>
          <ProductCard
            product={product}
            href={accessoryHref(product.slug)}
            heading="h3"
          />
        </li>
      ))}
    </ul>
  );
}

export function NewsPreview({
  result,
}: {
  result: Awaited<ReturnType<typeof loadArticles>>;
}) {
  if (result.kind !== "ok") return <Unavailable what="Articles" />;
  if (!result.items.length)
    return (
      <EmptyState headingLevel={3} title="No articles yet">
        Articles appear here after editorial review.
      </EmptyState>
    );
  return (
    <ul className="max-w-reading divide-y divide-line border-y border-line">
      {result.items.slice(0, PREVIEW_COUNT).map((article) => (
        <li key={article.slug} className="py-6">
          <p className="text-sm text-secondary">
            {categoryLabels[article.category]} ·{" "}
            <time dateTime={article.publishedAt}>
              {articleDate(article.publishedAt)}
            </time>
            {article.isDemo ? " · Demo data" : ""}
          </p>
          <h3 className="mt-1 font-display text-xl font-semibold text-balance break-words">
            <Link
              href={articleHref(article.slug)}
              className="inline-flex min-h-11 items-center underline-offset-4 hover:underline"
            >
              {article.title}
            </Link>
          </h3>
        </li>
      ))}
    </ul>
  );
}
