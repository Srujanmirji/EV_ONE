import { ChargerStation, ConnectorType } from "@evone/contracts";
import type { z } from "zod";

/** Readings older than this, or without a time, are reported as UNKNOWN. */
export const AVAILABILITY_TTL_MS = 15 * 60_000;
const CLOCK_SKEW_MS = 60_000;

/**
 * One source of station data. Records are untrusted until `readStation` has
 * validated them. Nothing is stored: a real source's terms must be checked
 * before any caching (03_Engineering/04_external_integrations.md).
 */
export interface ChargerProvider {
  readonly id: string;
  fetchStations(): Promise<unknown[]>;
}

export const CHARGER_PROVIDER = Symbol("CHARGER_PROVIDER");

const providerRecord = ChargerStation.extend({
  availability: ChargerStation.shape.availability.partial().optional(),
});
type ProviderRecord = z.input<typeof providerRecord>;

/** Null when the record is not usable. Availability is never guessed. */
export function readStation(
  record: unknown,
  now: Date,
  onConnectorDropped?: () => void,
): z.infer<typeof ChargerStation> | null {
  let raw = record as {
    availability?: Record<string, unknown>;
    connectors?: unknown;
  } | null;
  // A plug type this code does not know is left out, never guessed.
  if (Array.isArray(raw?.connectors)) {
    const known = raw.connectors.filter(
      (c: { type?: unknown } | null) =>
        ConnectorType.safeParse(c?.type).success,
    );
    if (known.length < raw.connectors.length) {
      if (!known.length) return null;
      onConnectorDropped?.();
      raw = { ...raw, connectors: known };
    }
  }
  // A status this code does not know is UNKNOWN, not a rejected station.
  const status = ChargerStation.shape.availability.shape.status.safeParse(
    raw?.availability?.status,
  );
  const parsed = providerRecord.safeParse(
    raw?.availability
      ? {
          ...raw,
          availability: {
            ...raw.availability,
            status: status.success ? status.data : "UNKNOWN",
          },
        }
      : raw,
  );
  if (!parsed.success) return null;
  const { availability, ...station } = parsed.data;
  const observedAt = availability?.observedAt ?? null;
  const age = observedAt ? now.getTime() - Date.parse(observedAt) : NaN;
  const fresh = age >= -CLOCK_SKEW_MS && age <= AVAILABILITY_TTL_MS;
  return {
    ...station,
    availability: {
      status: fresh ? (availability?.status ?? "UNKNOWN") : "UNKNOWN",
      observedAt,
    },
  };
}

const source = (updatedAt: string | null) => ({
  name: "EVONE demo data",
  attribution: "Fictional stations made up by EVONE for testing.",
  updatedAt,
});

/**
 * Obviously fictional stations in open sea near 0°, 0°. Times are relative to
 * now so that fresh, stale and missing readings can all be seen.
 */
export function demoChargerProvider(
  clock: () => Date = () => new Date(),
): ChargerProvider {
  return {
    id: "demo",
    fetchStations() {
      const ago = (minutes: number) =>
        new Date(clock().getTime() - minutes * 60_000).toISOString();
      const stations: ProviderRecord[] = [
        {
          id: "demo-harbour",
          name: "DEMO Harbour Charge Point (fictional)",
          address: "1 Nowhere Lane (not a real place)",
          city: "DEMO City",
          latitude: 0.01,
          longitude: 0.01,
          connectors: [
            { type: "CCS2", powerKw: 60, count: 2 },
            { type: "TYPE2_AC", powerKw: 7.4, count: 4 },
          ],
          availability: { status: "AVAILABLE", observedAt: ago(2) },
          source: source(ago(60)),
          isDemo: true,
        },
        {
          id: "demo-market",
          name: "DEMO Market Swap Corner (fictional)",
          address: "2 Imaginary Road (not a real place)",
          city: "DEMO City",
          latitude: 0.02,
          longitude: 0.02,
          connectors: [{ type: "BHARAT_AC001", powerKw: 3.3, count: 3 }],
          // Three hours old, so it is shown as UNKNOWN.
          availability: { status: "IN_USE", observedAt: ago(180) },
          source: source(ago(1440)),
          isDemo: true,
        },
        {
          id: "demo-highway",
          name: "DEMO Highway Fast Hub (fictional)",
          address: "3 Pretend Highway (not a real place)",
          city: "DEMO Town",
          latitude: 0.03,
          longitude: 0.03,
          connectors: [
            { type: "CCS2", powerKw: 120, count: 1 },
            { type: "CHADEMO", powerKw: null, count: null },
          ],
          source: source(null),
          isDemo: true,
        },
      ];
      return Promise.resolve(stations);
    },
  };
}
