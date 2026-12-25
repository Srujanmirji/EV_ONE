import type { ChargerStation } from "@evone/contracts";
import { buttonClasses, Card } from "@evone/ui";
import Link from "next/link";
import { availabilityText, connectorText, directionsUrl, when } from "./format";

export function DemoNotice() {
  return (
    <p className="rounded-card bg-mist p-4 font-semibold">
      Demo data. These stations are made up for testing. You cannot charge at
      any of them.
    </p>
  );
}

function Connectors({ station }: { station: ChargerStation }) {
  return (
    <ul aria-label="Connectors" className="flex flex-col gap-1">
      {station.connectors.map((connector) => (
        <li key={`${connector.type}-${connector.powerKw}`}>
          {connectorText(connector)}
        </li>
      ))}
    </ul>
  );
}

const provenance = ({ source }: ChargerStation) =>
  `Source: ${source.name}. Last updated: ${when(source.updatedAt)}.`;

export function StationCard({ station }: { station: ChargerStation }) {
  return (
    <Card className="flex h-full flex-col gap-3">
      <h2 className="font-display text-xl font-semibold break-words">
        <Link
          href={`/charging/${station.id}`}
          className="inline-block min-h-11 py-2 underline underline-offset-4"
        >
          {station.name}
        </Link>
      </h2>
      <p className="text-secondary">
        {station.address}, {station.city}
      </p>
      <p className="font-semibold">{availabilityText(station.availability)}</p>
      <Connectors station={station} />
      <p className="mt-auto text-sm text-secondary">{provenance(station)}</p>
    </Card>
  );
}

export function StationDetail({ station }: { station: ChargerStation }) {
  return (
    <div className="flex flex-col gap-6">
      <h1 className="font-display text-3xl font-semibold break-words sm:text-4xl">
        {station.name}
      </h1>
      {station.isDemo ? <DemoNotice /> : null}
      <address className="text-lg not-italic">
        {station.address}, {station.city}
      </address>
      <p className="font-semibold">{availabilityText(station.availability)}</p>
      <section aria-labelledby="connectors-heading">
        <h2
          id="connectors-heading"
          className="mb-2 font-display text-xl font-semibold"
        >
          Connectors and power
        </h2>
        <Connectors station={station} />
      </section>
      <a
        href={directionsUrl(station)}
        rel="noreferrer"
        className={buttonClasses("primary", "lg", "self-start")}
      >
        Navigate with Google Maps
      </a>
      <p className="text-sm text-secondary">
        {provenance(station)} {station.source.attribution} Check at the station
        before you rely on it.
      </p>
    </div>
  );
}
