import { expect, it, vi } from "vitest";
import { ChargingService } from "./charging.service.js";
import {
  AVAILABILITY_TTL_MS,
  demoChargerProvider,
  readStation,
} from "./provider.js";

const now = new Date("2026-12-25T12:00:00.000Z");
const ago = (ms: number) => new Date(now.getTime() - ms).toISOString();

async function base() {
  const [first] = await demoChargerProvider(() => now).fetchStations();
  return first as Record<string, unknown>;
}

it.each([
  ["fresh", { status: "AVAILABLE", observedAt: ago(0) }, "AVAILABLE"],
  [
    "at the limit",
    { status: "IN_USE", observedAt: ago(AVAILABILITY_TTL_MS) },
    "IN_USE",
  ],
  [
    "stale",
    { status: "AVAILABLE", observedAt: ago(AVAILABILITY_TTL_MS + 1) },
    "UNKNOWN",
  ],
  [
    "from the future",
    { status: "AVAILABLE", observedAt: ago(-3_600_000) },
    "UNKNOWN",
  ],
  ["without a time", { status: "AVAILABLE" }, "UNKNOWN"],
  [
    "an unrecognised status",
    { status: "PROBABLY", observedAt: ago(0) },
    "UNKNOWN",
  ],
  ["missing", undefined, "UNKNOWN"],
])("availability that is %s reads as %s", async (_name, value, expected) => {
  const station = readStation({ ...(await base()), availability: value }, now);
  expect(station?.availability.status).toBe(expected);
});

it("keeps the source and its update time", async () => {
  const station = readStation(await base(), now);
  expect(station?.source).toEqual((await base()).source);
});

it("rejects an unusable record", async () => {
  expect(readStation({ ...(await base()), latitude: 200 }, now)).toBeNull();
  expect(readStation({ ...(await base()), source: undefined }, now)).toBeNull();
  expect(readStation(null, now)).toBeNull();
});

it("drops only the connector it does not know", async () => {
  const record = await base();
  const [ccs2] = record.connectors as Record<string, unknown>[];
  const unknown = { type: "GB_T", powerKw: 30, count: 1 };
  const dropped = vi.fn();

  const station = readStation(
    { ...record, connectors: [ccs2, unknown] },
    now,
    dropped,
  );
  expect(station?.connectors).toEqual([ccs2]);
  expect(dropped).toHaveBeenCalledOnce();

  expect(readStation({ ...record, connectors: [unknown] }, now)).toBeNull();
});

it("gives up with a 503 when the source does not answer", async () => {
  vi.useFakeTimers();
  try {
    const service = (fetchStations: () => Promise<unknown[]>) =>
      new ChargingService({} as never, { id: "test", fetchStations });

    const hung = expect(
      service(() => new Promise(() => {})).list("request", {}),
    ).rejects.toMatchObject({ status: 503 });
    await vi.advanceTimersByTimeAsync(5000);
    await hung;

    await service(() => Promise.resolve([])).list("request", {});
    expect(vi.getTimerCount()).toBe(0);
  } finally {
    vi.useRealTimers();
  }
});

it("only ever offers stations labelled as fictional", async () => {
  const records = await demoChargerProvider(() => now).fetchStations();
  for (const record of records) {
    const station = readStation(record, now)!;
    expect(station.isDemo).toBe(true);
    expect(station.name).toMatch(/^DEMO .*\(fictional\)$/);
  }
});
