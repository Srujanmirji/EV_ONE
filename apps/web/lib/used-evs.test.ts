import { describe, expect, it } from "vitest";
import {
  formatInrFromPaise,
  formatKilometres,
  formatOwnership,
} from "./format";
import {
  activeUsedEvFilterCount,
  loadUsedEvDetail,
  loadUsedEvs,
  parseUsedEvFilters,
  usedEvDetailHref,
  usedEvFilterChips,
  usedEvRangeMessage,
  usedEvsHref,
} from "./used-evs";

describe("parseUsedEvFilters and URL helpers", () => {
  it("parses valid URL parameters, converts whole rupees to paise, and ignores blank form inputs", () => {
    const parsed = parseUsedEvFilters({
      brandSlug: "demo-motors",
      vehicleType: "CAR",
      city: "  DEMO Pune ",
      maxPriceInr: "950000",
      minYear: "2022",
      maxOdometerKm: "20000",
      sort: "YEAR_DESC",
      cursor: "",
    });
    expect(parsed).toEqual({
      brandSlug: "demo-motors",
      modelSlug: undefined,
      vehicleType: "CAR",
      city: "DEMO Pune",
      minPricePaise: undefined,
      maxPricePaise: "95000000",
      minPriceInr: undefined,
      maxPriceInr: "950000",
      minYear: 2022,
      maxYear: undefined,
      maxOdometerKm: 20000,
      sort: "YEAR_DESC",
      cursor: undefined,
    });
    expect(activeUsedEvFilterCount(parsed!)).toBe(6);
    expect(usedEvsHref(parsed!)).toBe(
      "/used-evs?brandSlug=demo-motors&vehicleType=CAR&city=DEMO+Pune&maxPriceInr=950000&minYear=2022&maxOdometerKm=20000&sort=YEAR_DESC",
    );
    expect(usedEvDetailHref("demo-listing-123")).toBe(
      "/used-evs/demo-listing-123",
    );
  });

  it("rejects invalid parameters, inverted ranges, and unknown query keys", () => {
    for (const bad of [
      { vehicleType: "TRUCK" },
      { brandSlug: "BAD_SLUG!" },
      { maxPriceInr: "0" },
      { minPriceInr: "100000", minPricePaise: "10000000" },
      { minPriceInr: "900000", maxPriceInr: "500000" },
      { minYear: "2025", maxYear: "2021" },
      { maxOdometerKm: "-5" },
      { sort: "RANDOM" },
      { unexpected: "1" },
    ]) {
      expect(parseUsedEvFilters(bad)).toBeNull();
    }
  });
});

it("reads a grouped kilometre limit", () => {
  expect(parseUsedEvFilters({ maxOdometerKm: "20,000" })?.maxOdometerKm).toBe(
    20000,
  );
});

describe("marketplace formatters", () => {
  it("formats paise as INR currency, kilometres, and ownership ordinals", () => {
    expect(formatInrFromPaise("95000000")).toBe("₹9,50,000");
    expect(formatInrFromPaise("123456")).toBe("₹1,234.56");
    expect(formatKilometres(14200)).toBe("14,200 km");
    expect(formatOwnership(1)).toBe("1st owner");
    expect(formatOwnership(2)).toBe("2nd owner");
    expect(formatOwnership(3)).toBe("3rd owner");
    expect(formatOwnership(4)).toBe("4th owner");
  });
});

describe("loadUsedEvs", () => {
  const brandsPayload = {
    data: [
      {
        id: "7f088e6e-32fd-4086-af08-0aef72dabef2",
        slug: "demo-motors",
        name: "DEMO Motors",
        vehicleTypes: ["CAR"],
        isDemo: true,
      },
    ],
  };

  const listingsPayload = {
    data: [
      {
        id: "1a088e6e-32fd-4086-af08-0aef72dabef2",
        slug: "demo-listing-1",
        year: 2024,
        odometerKm: 12000,
        city: "DEMO Pune",
        askingPricePaise: "90000000",
        ownershipCount: 1,
        isDemo: true,
        publishedAt: "2026-11-15T06:00:00.000Z",
        sellerType: "INDIVIDUAL_OWNER",
        photoCount: 2,
        vehicle: {
          brand: { slug: "demo-motors", name: "DEMO Motors" },
          model: {
            slug: "demo-hatch",
            name: "DEMO Hatch",
            vehicleType: "CAR",
          },
          variant: {
            id: "2b088e6e-32fd-4086-af08-0aef72dabef2",
            slug: "demo-lr",
            name: "LR",
            specs: {
              batteryKwh: 40.5,
              claimedRange: { km: 400, standard: "MIDC" },
              motorKw: null,
              chargingAcKw: null,
              chargingDcKw: null,
              warrantyText: null,
            },
          },
        },
      },
    ],
    page: { nextCursor: null, hasMore: false },
  };

  it("returns ok with brands and listings from the SDK", async () => {
    const fakeFetch: typeof fetch = async (input) => {
      const url =
        typeof input === "string"
          ? input
          : input instanceof URL
            ? input.toString()
            : input.url;
      if (url.endsWith("/brands")) {
        return new Response(JSON.stringify(brandsPayload), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response(JSON.stringify(listingsPayload), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    };
    const result = await loadUsedEvs(
      { city: "DEMO Pune" },
      { apiOrigin: "http://127.0.0.1:4000", fetch: fakeFetch },
    );
    expect(result.kind).toBe("ok");
    if (result.kind === "ok") {
      expect(result.listings).toHaveLength(1);
      expect(result.filters.city).toBe("DEMO Pune");
    }
  });

  it("maps 400 cursor responses to invalid-filters and missing API_BASE_URL to unavailable", async () => {
    const unavailable = await loadUsedEvs({}, { apiOrigin: "" });
    expect(unavailable).toEqual({ kind: "unavailable" });

    const badCursorFetch: typeof fetch = async (input) => {
      const url =
        typeof input === "string"
          ? input
          : input instanceof URL
            ? input.toString()
            : input.url;
      if (url.endsWith("/brands")) {
        return new Response(JSON.stringify(brandsPayload), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response(
        JSON.stringify({
          error: {
            code: "VALIDATION_ERROR",
            message: "Invalid request",
            requestId: "7f088e6e-32fd-4086-af08-0aef72dabef2",
            fields: { cursor: "Invalid or expired cursor" },
          },
        }),
        { status: 400, headers: { "Content-Type": "application/json" } },
      );
    };
    const invalid = await loadUsedEvs(
      { cursor: "expired-cursor" },
      { apiOrigin: "http://127.0.0.1:4000", fetch: badCursorFetch },
    );
    expect(invalid.kind).toBe("invalid-filters");
  });
});

describe("rupee bounds as people type them", () => {
  it.each(["5,00,000", "500,000", " 500 000 "])("reads %j", (typed) => {
    expect(parseUsedEvFilters({ minPriceInr: typed })).toMatchObject({
      minPricePaise: "50000000",
      minPriceInr: "500000",
    });
  });
});

describe("loadUsedEvDetail", () => {
  const detailPayload = {
    data: {
      id: "1a088e6e-32fd-4086-af08-0aef72dabef2",
      slug: "demo-listing-1",
      year: 2024,
      odometerKm: 12000,
      city: "DEMO Pune",
      askingPricePaise: "90000000",
      ownershipCount: 1,
      isDemo: true,
      publishedAt: "2026-11-15T06:00:00.000Z",
      sellerType: "INDIVIDUAL_OWNER",
      photoCount: 1,
      conditionNotes: "DEMO synthetic condition notes.",
      media: [
        {
          id: "3c088e6e-32fd-4086-af08-0aef72dabef2",
          position: 0,
          alt: "DEMO synthetic side profile",
        },
      ],
      sources: [
        {
          fieldName: "BATTERY_KWH",
          valueText: "40.5 kWh usable",
          sourceUrl: "https://example.com/battery",
          sourceKind: "OEM",
          effectiveAt: null,
          reviewedAt: "2026-11-03T10:00:00.000Z",
        },
      ],
      vehicle: {
        brand: { slug: "demo-motors", name: "DEMO Motors" },
        model: {
          slug: "demo-hatch",
          name: "DEMO Hatch",
          vehicleType: "CAR",
        },
        variant: {
          id: "2b088e6e-32fd-4086-af08-0aef72dabef2",
          slug: "demo-lr",
          name: "LR",
          specs: {
            batteryKwh: 40.5,
            claimedRange: { km: 400, standard: "MIDC" },
            motorKw: null,
            chargingAcKw: null,
            chargingDcKw: null,
            warrantyText: null,
          },
        },
      },
    },
  };

  it("rejects malformed slugs immediately without calling fetch", async () => {
    let called = false;
    const result = await loadUsedEvDetail("Not A Slug!", {
      apiOrigin: "http://127.0.0.1:4000",
      fetch: async () => {
        called = true;
        return new Response(null, { status: 500 });
      },
    });
    expect(result).toEqual({ kind: "not-found" });
    expect(called).toBe(false);
  });

  it("loads published detail and filters the current listing out of related results", async () => {
    const relatedItem = {
      ...detailPayload.data,
      id: "9f088e6e-32fd-4086-af08-0aef72dabef2",
      slug: "demo-listing-2",
    };
    const fakeFetch: typeof fetch = async (input) => {
      const url =
        typeof input === "string"
          ? input
          : input instanceof URL
            ? input.toString()
            : input.url;
      if (url.includes("/used-evs/demo-listing-1")) {
        return new Response(JSON.stringify(detailPayload), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response(
        JSON.stringify({
          data: [detailPayload.data, relatedItem],
          page: { nextCursor: null, hasMore: false },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    };

    const result = await loadUsedEvDetail("demo-listing-1", {
      apiOrigin: "http://127.0.0.1:4000",
      fetch: fakeFetch,
    });
    expect(result.kind).toBe("ok");
    if (result.kind === "ok") {
      expect(result.data.listing.slug).toBe("demo-listing-1");
      expect((await result.data.related).map((r) => r.slug)).toEqual([
        "demo-listing-2",
      ]);
    }
  });

  it("maps 404 to not-found and missing API_BASE_URL to unavailable", async () => {
    expect(await loadUsedEvDetail("demo-listing-1", { apiOrigin: "" })).toEqual(
      { kind: "unavailable" },
    );

    const notFound = await loadUsedEvDetail("demo-listing-missing", {
      apiOrigin: "http://127.0.0.1:4000",
      fetch: async () =>
        new Response(
          JSON.stringify({
            error: {
              code: "NOT_FOUND",
              message: "Listing not found",
              requestId: "7f088e6e-32fd-4086-af08-0aef72dabef2",
            },
          }),
          { status: 404, headers: { "Content-Type": "application/json" } },
        ),
    });
    expect(notFound).toEqual({ kind: "not-found" });
  });
});

describe("filter URL round trip, chips and ranges", () => {
  const every = {
    sellerType: "DEALER",
    brandSlug: "demo-motors",
    modelSlug: "demo-hatch",
    vehicleType: "CAR",
    city: "DEMO Pune",
    minPriceInr: "500000",
    maxPriceInr: "950000",
    minYear: "2021",
    maxYear: "2024",
    maxOdometerKm: "20000",
    sort: "YEAR_DESC",
    cursor: "abc",
  };

  it("parses and rebuilds every filter", () => {
    const filters = parseUsedEvFilters(every)!;
    const rebuilt = Object.fromEntries(
      new URL(usedEvsHref(filters), "http://x").searchParams,
    );
    expect(rebuilt).toEqual(every);
    expect(parseUsedEvFilters(rebuilt)).toEqual(filters);
    expect(activeUsedEvFilterCount(filters)).toBe(10);
    expect(parseUsedEvFilters({ sellerType: "BROKER" })).toBeNull();
  });

  it("gives every active filter a chip that removes only that filter", () => {
    const filters = parseUsedEvFilters(every)!;
    const chips = usedEvFilterChips(
      filters,
      [{ slug: "demo-motors", name: "DEMO Motors" }],
      [{ slug: "demo-hatch", name: "DEMO Hatch" }],
    );
    expect(chips.map((c) => c.label)).toEqual([
      "Brand: DEMO Motors",
      "Model: DEMO Hatch",
      "Type: Car",
      "Seller: Dealer",
      "City: DEMO Pune",
      "Min price: ₹5,00,000",
      "Max price: ₹9,50,000",
      "From year: 2021",
      "Up to year: 2024",
      "Max kilometres: 20,000 km",
    ]);
    const query = (i: number) =>
      new URL(chips[i]!.href, "http://x").searchParams;
    // A model belongs to its brand, so both go together.
    expect(query(0).has("brandSlug") || query(0).has("modelSlug")).toBe(false);
    expect(query(1).get("brandSlug")).toBe("demo-motors");
    expect(query(1).has("modelSlug")).toBe(false);
    expect(query(5).has("minPriceInr")).toBe(false);
    expect(query(5).get("maxPriceInr")).toBe("950000");
    // Removing a filter goes back to the first page.
    expect(chips.every((c) => !c.href.includes("cursor="))).toBe(true);
  });

  it("names an inverted price or year range", () => {
    expect(
      usedEvRangeMessage({ minPriceInr: "900000", maxPriceInr: "500000" }),
    ).toMatch(/minimum price is higher than the maximum/i);
    expect(usedEvRangeMessage({ minYear: "2025", maxYear: "2021" })).toMatch(
      /minimum model year is later than the maximum/i,
    );
    expect(usedEvRangeMessage(every)).toBeUndefined();
  });

  const brandId = "7f088e6e-32fd-4086-af08-0aef72dabef2";
  const load = async (
    params: Record<string, string>,
    moreModels: string | null = null,
  ) => {
    const requests: URL[] = [];
    const result = await loadUsedEvs(params, {
      apiOrigin: "http://127.0.0.1:4000",
      fetch: async (input) => {
        const url = new URL(input instanceof Request ? input.url : input);
        requests.push(url);
        const data = url.pathname.endsWith("/brands")
          ? [{ id: brandId, slug: "demo-motors", name: "DEMO Motors" }]
          : url.pathname.endsWith("/models")
            ? [{ slug: "demo-hatch", name: "DEMO Hatch" }]
            : [];
        const nextCursor = url.pathname.endsWith("/models") ? moreModels : null;
        return Response.json({ data, page: { nextCursor } });
      },
    });
    const listings = requests.find((u) => u.pathname.endsWith("/listings"))!;
    return { result, requests, listings };
  };

  it("keeps a model that may be on a later page of the brand's models", async () => {
    const { listings } = await load(
      { brandSlug: "demo-motors", modelSlug: "demo-later" },
      "more",
    );
    expect(listings.searchParams.get("modelSlug")).toBe("demo-later");
  });

  it("drops a model that does not belong to the chosen brand", async () => {
    const other = await load({
      brandSlug: "demo-motors",
      modelSlug: "other-model",
      sellerType: "DEALER",
    });
    expect(other.listings.searchParams.has("modelSlug")).toBe(false);
    expect(other.listings.searchParams.get("sellerType")).toBe("DEALER");
    expect(other.result).toMatchObject({
      kind: "ok",
      models: [{ slug: "demo-hatch", name: "DEMO Hatch" }],
    });
    expect(
      other.requests
        .find((u) => u.pathname.endsWith("/models"))!
        .searchParams.get("brandId"),
    ).toBe(brandId);

    const own = await load({
      brandSlug: "demo-motors",
      modelSlug: "demo-hatch",
    });
    expect(own.listings.searchParams.get("modelSlug")).toBe("demo-hatch");
  });
});

it("reads rupees with paise back into the same bound", () => {
  expect(parseUsedEvFilters({ minPriceInr: "500000.01" })).toMatchObject({
    minPricePaise: "50000001",
    minPriceInr: undefined,
  });
  expect(parseUsedEvFilters({ minPriceInr: "500000.1" })).toBeNull();
});
