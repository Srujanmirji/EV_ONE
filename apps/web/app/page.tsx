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

import { loadUsedEvs } from "@/lib/used-evs";
import { Icon, type IconName } from "@/components/home/icons";
import { SavingsBanner } from "@/components/home/savings-banner";

export const metadata: Metadata = { alternates: { canonical: "/" } };
// Live API data on every request; a build has no API to prerender from.
export const dynamic = "force-dynamic";

// Charging and finance are deferred until after the pilot and say so.
const shortcuts: {
  href: string;
  icon: IconName;
  title: string;
  text: string;
  soon?: boolean;
}[] = [
  {
    href: "/used-evs",
    icon: "car",
    title: "Buy & sell EVs",
    text: "Pre-owned marketplace",
  },
  {
    href: "/accessories",
    icon: "bag",
    title: "Accessories",
    text: "EV and car accessories",
  },
  {
    href: "/evs",
    icon: "bolt",
    title: "Explore EVs",
    text: "Models and specs",
  },
  {
    href: "/calculator",
    icon: "calculator",
    title: "Savings calculator",
    text: "Know your EV savings",
  },
  {
    href: "/charging",
    icon: "pin",
    title: "Charging stations",
    text: "Find chargers",
    soon: true,
  },
  {
    href: "/news",
    icon: "news",
    title: "News & reviews",
    text: "Latest EV updates",
  },
  {
    href: "/finance",
    icon: "shield",
    title: "Loans & insurance",
    text: "EV finance",
    soon: true,
  },
];

// Statements that are true today, in place of the mockup's counts.
const facts: [IconName, string, string][] = [
  ["check", "Reviewed", "listings before they publish"],
  ["news", "Sourced", "vehicle specifications"],
  ["user", "Direct", "enquiries to sellers"],
  ["pin", "India", "where EVONE is built"],
];

const eyebrow = "text-sm font-semibold tracking-widest uppercase";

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
    models:
      c.kind === "ok" ? c.models.map(({ slug, name }) => ({ slug, name })) : [],
    categories: a.kind === "ok" ? a.categories : [],
    vehicles: a.kind === "ok" ? a.vehicles : [],
  }));

  return (
    <main id="main" tabIndex={-1} className="flex-1">
      <section data-dark-hero className="relative bg-graphite text-paper">
        {/* eslint-disable-next-line @next/next/no-img-element -- a local SVG needs no optimizer */}
        <img
          src="/home/hero.svg"
          alt=""
          className="absolute inset-0 hidden size-full object-cover object-right md:block"
        />
        <div className="absolute inset-0 hidden bg-linear-to-r from-graphite via-graphite/70 via-40% to-transparent to-70% md:block" />
        <div className="relative mx-auto w-full max-w-content px-4 pt-12 pb-8 sm:px-8 sm:pt-16">
          <p className={`${eyebrow} text-titanium`}>The EV ecosystem</p>
          <h1 className="mt-4 font-display text-display">
            <span className="block font-bold">Everything EV.</span>
            <span className="block font-light">One Premium Platform.</span>
          </h1>
          <p className="mt-5 max-w-md text-base text-titanium sm:text-lg">
            Buy, sell and explore electric vehicles and accessories, all in one
            place.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link
              href="/used-evs"
              className={buttonClasses(
                "secondary",
                "lg",
                "gap-2 focus-visible:outline-paper",
              )}
            >
              Explore Used EVs
              <Icon name="arrow" />
            </Link>
            <a
              href="#ecosystem"
              className={buttonClasses(
                "on-dark",
                "lg",
                "focus-visible:outline-paper",
              )}
            >
              Discover EVONE
            </a>
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element -- same artwork, stacked on phones */}
          <img src="/home/car.svg" alt="" className="mt-8 w-full md:hidden" />
          <ul className="mt-8 grid grid-cols-2 gap-4 pb-20 lg:mt-20 lg:grid-cols-4">
            {facts.map(([icon, title, text]) => (
              <li key={title} className="flex items-center gap-3">
                <Icon name={icon} className="size-7 text-titanium" />
                <p>
                  <span className="block font-display text-xl font-semibold">
                    {title}
                  </span>
                  <span className="block text-sm text-titanium">{text}</span>
                </p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <div className="relative z-10 mx-auto -mt-16 w-full max-w-content px-4 sm:px-8">
        <Suspense fallback={<HomeSearch {...NO_OPTIONS} />}>
          <Search options={options} />
        </Suspense>
      </div>

      <section
        id="ecosystem"
        aria-labelledby="ecosystem-heading"
        className="mx-auto w-full max-w-content scroll-mt-20 px-4 pt-14 text-center sm:px-8"
      >
        <p className={`${eyebrow} text-secondary`}>Explore the ecosystem</p>
        <h2
          id="ecosystem-heading"
          className="mt-2 font-display text-3xl font-semibold text-balance sm:text-4xl"
        >
          A Complete EV Experience
        </h2>
        <p className="mt-2 text-secondary">
          Everything you need to own, run and get more from your electric
          vehicle.
        </p>
        <ul className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
          {shortcuts.map((item) => (
            <li key={item.href}>
              <Link
                href={item.href}
                className="flex h-full flex-col items-center gap-2 rounded-card border border-line bg-paper px-2 py-5 shadow-sm hover:border-control-border"
              >
                <Icon name={item.icon} className="size-7" />
                <span className="text-sm font-semibold">{item.title}</span>
                <span className="text-xs text-secondary">
                  {item.soon ? "Coming soon" : item.text}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <PreviewSection
        id="used-heading"
        eyebrow="Used EVs"
        title="Quality Pre-Owned EVs"
        href="/used-evs"
        linkLabel="View all used EVs"
      >
        <Suspense fallback={<Skeleton label="Loading used EVs" />}>
          <Used result={used} />
        </Suspense>
      </PreviewSection>

      <SavingsBanner />

      <PreviewSection
        id="new-heading"
        eyebrow="New EVs"
        title="Discover What's Next"
        href="/evs"
        linkLabel="Browse the catalogue"
      >
        <Suspense fallback={<Skeleton label="Loading new EVs" />}>
          <Catalogue result={catalogue} />
        </Suspense>
      </PreviewSection>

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
