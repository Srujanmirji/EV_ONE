import {
  Button,
  buttonClasses,
  EmptyState,
  ErrorState,
  SelectField,
  TextField,
} from "@evone/ui";
import { headers } from "next/headers";
import Link from "next/link";
import { connectorLabels } from "@/components/charging/format";
import { DemoNotice, StationCard } from "@/components/charging/station-view";
import { ComingSoon } from "@/components/coming-soon";
import type { SearchParams } from "@/lib/catalogue";
import { chargingEnabled } from "@/lib/charging/config";
import { loadStations, type StationsResult } from "@/lib/charging/load";
import { sectionFor } from "@/lib/site";
import { sectionMetadata } from "@/lib/site-metadata";

const section = sectionFor("/charging");
export const metadata = sectionMetadata(section);
export const dynamic = "force-dynamic";

export default async function ChargingPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  if (!chargingEnabled()) return <ComingSoon section={section} />;
  const result = await loadStations(await searchParams, {
    forwardedFor: (await headers()).get("x-forwarded-for"),
  });

  return (
    <main id="main" tabIndex={-1} className="flex-1">
      <section className="bg-graphite text-paper">
        <div className="mx-auto w-full max-w-content px-4 py-14 sm:px-8 sm:py-20">
          <h1 className="max-w-3xl font-display text-4xl font-semibold text-balance sm:text-5xl">
            {section.title}
          </h1>
          <p className="mt-6 max-w-prose text-lg text-titanium">
            {section.description} Every station shows where its details came
            from and when they were last updated.
          </p>
        </div>
      </section>
      <div className="mx-auto w-full max-w-content px-4 py-10 sm:px-8 sm:py-14">
        {result.kind === "unavailable" ? (
          <ErrorState
            title="Charging stations are unavailable right now"
            action={
              <Link href="/charging" className={buttonClasses("primary")}>
                Try again
              </Link>
            }
          >
            We could not load station data. Do not assume a charger is free or
            working.
          </ErrorState>
        ) : result.kind === "invalid-filters" ? (
          <ErrorState
            title="These filters are not valid"
            action={
              <Link href="/charging" className={buttonClasses("primary")}>
                Clear filters
              </Link>
            }
          >
            Clear the filters to see all stations.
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
  result: Extract<StationsResult, { kind: "ok" }>;
}) {
  const { stations, filters } = result;
  const filtered = Object.values(filters).some((v) => v !== undefined);
  return (
    <div className="grid items-start gap-8 lg:grid-cols-[18rem_1fr]">
      {/* A plain GET form: works without JavaScript and keeps filters in the URL. */}
      <form
        action="/charging"
        aria-labelledby="filters-heading"
        key={JSON.stringify(filters)}
        className="space-y-5"
      >
        <h2 id="filters-heading" className="font-display text-lg font-semibold">
          Filters
        </h2>
        <TextField
          label="City"
          name="city"
          maxLength={60}
          defaultValue={filters.city ?? ""}
        />
        <SelectField
          label="Connector"
          name="connector"
          defaultValue={filters.connector ?? ""}
        >
          <option value="">Any connector</option>
          {Object.entries(connectorLabels).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </SelectField>
        <SelectField
          label="Minimum power"
          name="minKw"
          defaultValue={filters.minKw?.toString() ?? ""}
        >
          <option value="">Any power</option>
          {[3, 7, 22, 50, 100].map((kw) => (
            <option key={kw} value={kw}>
              {kw} kW or more
            </option>
          ))}
        </SelectField>
        <div className="flex flex-wrap gap-3">
          <Button type="submit">Show stations</Button>
          {filtered ? (
            <Link href="/charging" className={buttonClasses("secondary")}>
              Clear
            </Link>
          ) : null}
        </div>
      </form>

      <div className="flex min-w-0 flex-col gap-6">
        {stations.some((s) => s.isDemo) ? <DemoNotice /> : null}
        <p aria-live="polite" className="text-secondary">
          {stations.length === 0
            ? "No stations to show"
            : `Showing ${stations.length} ${stations.length === 1 ? "station" : "stations"}`}
        </p>
        {stations.length === 0 ? (
          <EmptyState
            title={
              filtered ? "No stations match these filters" : "No stations yet"
            }
            action={
              filtered ? (
                <Link href="/charging" className={buttonClasses("secondary")}>
                  Clear filters
                </Link>
              ) : undefined
            }
          />
        ) : (
          <ul className="grid gap-4 md:grid-cols-2">
            {stations.map((station) => (
              <li key={station.id}>
                <StationCard station={station} />
              </li>
            ))}
          </ul>
        )}
        {/* Placeholder: a map needs a tile source whose terms allow our use. */}
        <p className="text-sm text-secondary">
          There is no map view yet. Every station is in this list, and each
          station page can open directions.
        </p>
      </div>
    </div>
  );
}
