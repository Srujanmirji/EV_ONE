import type { ChargerStation } from "@evone/contracts";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { chargingAdminEnabled, chargingEnabled } from "@/lib/charging/config";
import {
  loadStation,
  loadStations,
  parseStationFilters,
} from "@/lib/charging/load";
import { StationCard, StationDetail } from "./station-view";

const station: ChargerStation = {
  id: "demo-one",
  name: "DEMO One (fictional)",
  address: "1 Nowhere",
  city: "DEMO City",
  latitude: 0.01,
  longitude: 0.02,
  connectors: [{ type: "CCS2", powerKw: null, count: 1 }],
  availability: { status: "UNKNOWN", observedAt: "2026-12-25T00:00:00.000Z" },
  source: { name: "Demo source", attribution: "Made up.", updatedAt: null },
  isDemo: true,
};

const reply = (status: number, body: unknown = {}) =>
  (() =>
    Promise.resolve(
      Response.json(body, { status }),
    )) as unknown as typeof fetch;

describe("charging web", () => {
  it("is off unless CHARGING_ENABLED is exactly true", () => {
    expect(chargingEnabled({})).toBe(false);
    expect(chargingEnabled({ CHARGING_ENABLED: "TRUE" })).toBe(false);
    expect(chargingEnabled({ CHARGING_ENABLED: "true" })).toBe(true);
    // The admin queue also needs sign-in.
    expect(chargingAdminEnabled({ CHARGING_ENABLED: "true" })).toBe(false);
  });

  it("reads filters from the URL and ignores blank ones", () => {
    expect(
      parseStationFilters({ city: " ", connector: "CCS2", minKw: "50" }),
    ).toEqual({ connector: "CCS2", minKw: 50 });
    expect(parseStationFilters({ connector: "PLUG" })).toBeNull();
  });

  it("says unavailable or not found instead of showing nothing", async () => {
    const at = { apiOrigin: "http://api.test" };
    expect(await loadStations({}, { ...at, fetch: reply(503) })).toEqual({
      kind: "unavailable",
    });
    expect(await loadStation("demo-one", { ...at, fetch: reply(404) })).toEqual(
      { kind: "not-found" },
    );
    expect(await loadStation("../x", { ...at, fetch: reply(200) })).toEqual({
      kind: "not-found",
    });
  });

  it("passes the visitor's address on, for the API's per-address limit", async () => {
    const seen: (string | null)[] = [];
    const spy = ((request: Request) => {
      seen.push(request.headers.get("x-forwarded-for"));
      return Promise.resolve(Response.json({}, { status: 404 }));
    }) as unknown as typeof fetch;
    const at = { apiOrigin: "http://api.test", fetch: spy };
    const visitor = { ...at, forwardedFor: "203.0.113.7" };
    await loadStations({}, visitor);
    await loadStation("demo-one", visitor);
    await loadStation("demo-one", at);
    expect(seen).toEqual(["203.0.113.7", "203.0.113.7", null]);
  });

  it("shows source, update time and unknown availability without guessing", () => {
    for (const html of [
      renderToStaticMarkup(<StationCard station={station} />),
      renderToStaticMarkup(<StationDetail station={station} />),
    ]) {
      expect(html).toContain("Status unavailable");
      expect(html).toContain("Made up.");
      expect(html).not.toContain("Reported");
      expect(html).toContain("Demo source");
      expect(html).toContain("Last updated: not provided");
      expect(html).toContain("power not stated");
    }
    expect(renderToStaticMarkup(<StationDetail station={station} />)).toContain(
      "destination=0.01,0.02",
    );
  });
});
