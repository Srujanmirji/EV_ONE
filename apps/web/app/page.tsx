import { buttonClasses, Skeleton } from "@evone/ui";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import {
  AccessoriesPreview,
  CataloguePreview,
  NewsPreview,
  PreviewSection,
  UsedPreview,
} from "@/components/home/previews";
import {
  HomeSearch,
  NO_OPTIONS,
  type SearchOptions,
} from "@/components/home/search-bar";
import { loadAccessories } from "@/lib/accessories";
import { loadArticles } from "@/lib/articles";
import { loadCatalogue } from "@/lib/catalogue";
import { sectionFor } from "@/lib/site";
import { loadUsedEvs } from "@/lib/used-evs";

export const metadata: Metadata = { alternates: { canonical: "/" } };
// Live API data on every request; a build has no API to prerender from.
export const dynamic = "force-dynamic";

// Charging and finance are deferred, so they are not shortcuts.
const shortcuts = [
  "/used-evs",
  "/evs",
  "/accessories",
  "/news",
  "/sell",
  "/calculator",
].map(sectionFor);

export default function HomePage() {
  // Started together, awaited separately: one slow or failed request only
  // affects its own section. The loaders return errors instead of throwing.
  const used = loadUsedEvs({ sort: "YEAR_DESC" });
  const catalogue = loadCatalogue({});
  const accessories = loadAccessories({});
  const news = loadArticles({});
  const options: Promise<SearchOptions> = Promise.all([
    used,
    catalogue,
    accessories,
  ]).then(([u, c, a]) => ({
    usedBrands: u.kind === "ok" ? u.brands : [],
    newBrands: c.kind === "ok" ? c.brands : [],
    categories: a.kind === "ok" ? a.categories : [],
    vehicles: a.kind === "ok" ? a.vehicles : [],
  }));

  return (
    <main id="main" tabIndex={-1} className="flex-1">
      <section className="bg-graphite text-paper">
        <div className="mx-auto w-full max-w-content px-4 pt-20 pb-32 sm:px-8 sm:pt-32 sm:pb-40">
          <p className="text-sm font-semibold tracking-widest text-titanium uppercase">
            Early preview
          </p>
          <h1 className="mt-4 max-w-3xl font-display text-display font-semibold text-balance">
            Everything EV.
            <br />
            One considered experience.
          </h1>
          <p className="mt-8 max-w-prose text-base text-titanium sm:text-lg">
            A place to discover electric vehicles and make informed ownership
            decisions. Built for India.
          </p>
          <Link
            href="/used-evs"
            className={buttonClasses(
              "secondary",
              "lg",
              "mt-10 focus-visible:outline-paper",
            )}
          >
            Explore Used EVs
          </Link>
        </div>
      </section>

      <div className="relative z-10 mx-auto -mt-20 w-full max-w-content px-4 sm:-mt-24 sm:px-8">
        <Suspense fallback={<HomeSearch {...NO_OPTIONS} />}>
          <Search options={options} />
        </Suspense>
      </div>

      <ul
        aria-label="Shortcuts"
        className="mx-auto flex w-full max-w-content flex-wrap gap-2 px-4 pt-8 sm:px-8"
      >
        {shortcuts.map((section) => (
          <li key={section.href}>
            <Link href={section.href} className={buttonClasses("secondary")}>
              {section.label}
            </Link>
          </li>
        ))}
      </ul>

      <PreviewSection
        id="used-heading"
        title="Used EVs"
        href="/used-evs"
        linkLabel="View all used EVs"
      >
        <Suspense fallback={<Skeleton label="Loading used EVs" />}>
          <Used result={used} />
        </Suspense>
      </PreviewSection>

      <PreviewSection
        id="new-heading"
        title="New EVs from the catalogue"
        href="/evs"
        linkLabel="Browse the catalogue"
      >
        <Suspense fallback={<Skeleton label="Loading new EVs" />}>
          <Catalogue result={catalogue} />
        </Suspense>
      </PreviewSection>

      <div className="mx-auto w-full max-w-content px-4 py-10 sm:px-8 sm:py-16">
        <section
          aria-labelledby="savings-heading"
          className="grid gap-8 rounded-card bg-graphite p-6 text-paper sm:p-10 lg:grid-cols-[1fr_auto] lg:items-center lg:gap-16"
        >
          <div>
            <h2
              id="savings-heading"
              className="max-w-2xl font-display text-3xl font-semibold text-balance sm:text-4xl"
            >
              What could your driving cost on electricity?
            </h2>
            <p className="mt-4 max-w-prose text-base text-titanium">
              Compare petrol or diesel with electricity using your own driving,
              efficiency and energy prices.
            </p>
            <p className="mt-3 max-w-prose text-sm text-titanium">
              An estimate, not a guarantee. Excludes maintenance, depreciation,
              charging losses and finance.
            </p>
          </div>
          <Link
            href="/calculator"
            className={buttonClasses(
              "secondary",
              "lg",
              "justify-self-start focus-visible:outline-paper",
            )}
          >
            Estimate my energy costs
          </Link>
        </section>
      </div>

      <PreviewSection
        id="accessories-heading"
        title="Accessories"
        href="/accessories"
        linkLabel="View all accessories"
      >
        <Suspense fallback={<Skeleton label="Loading accessories" />}>
          <Accessories result={accessories} />
        </Suspense>
      </PreviewSection>

      <PreviewSection
        id="news-heading"
        title="News and reviews"
        href="/news"
        linkLabel="View all articles"
      >
        <Suspense fallback={<Skeleton label="Loading articles" />}>
          <News result={news} />
        </Suspense>
      </PreviewSection>

      <section aria-labelledby="closing-heading" className="bg-ink text-paper">
        <div className="mx-auto w-full max-w-content px-4 py-section sm:px-8">
          <h2
            id="closing-heading"
            className="max-w-2xl font-display text-3xl font-semibold text-balance sm:text-4xl"
          >
            Compare new EVs by sourced specifications.
          </h2>
          <p className="mt-4 max-w-prose text-base text-titanium">
            Every range figure carries the test standard behind it.
          </p>
          <Link
            href="/evs"
            className={buttonClasses(
              "on-dark",
              "lg",
              "mt-8 focus-visible:outline-paper",
            )}
          >
            Explore new EVs
          </Link>
        </div>
      </section>
    </main>
  );
}

async function Search({ options }: { options: Promise<SearchOptions> }) {
  return <HomeSearch {...await options} />;
}

async function Used({ result }: { result: ReturnType<typeof loadUsedEvs> }) {
  return <UsedPreview result={await result} />;
}

async function Catalogue({
  result,
}: {
  result: ReturnType<typeof loadCatalogue>;
}) {
  return <CataloguePreview result={await result} />;
}

async function Accessories({
  result,
}: {
  result: ReturnType<typeof loadAccessories>;
}) {
  return <AccessoriesPreview result={await result} />;
}

async function News({ result }: { result: ReturnType<typeof loadArticles> }) {
  return <NewsPreview result={await result} />;
}
