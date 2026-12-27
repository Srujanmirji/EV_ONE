import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { parseAccessoryFilters } from "@/lib/accessories";
import { parseFilters } from "@/lib/catalogue";
import { parseUsedEvFilters } from "@/lib/used-evs";
import {
  AccessoriesPreview,
  CataloguePreview,
  NewsPreview,
  UsedPreview,
} from "./previews";
import { HomeSearch } from "./search-bar";
import { Shortcuts } from "./shortcuts";

const id = "00000000-0000-4000-8000-000000000001";
const brand = { id, slug: "demo", name: "Demo" };

const html = renderToStaticMarkup(
  <HomeSearch
    usedBrands={[brand as never]}
    newBrands={[brand as never]}
    categories={[{ slug: "cables", name: "Cables" }]}
    vehicles={[{ id, label: "Demo" }]}
  />,
);

const fields = (action: string) => {
  const form = html.split(`action="${action}"`)[1]!.split("</form>")[0]!;
  return [...form.matchAll(/ name="([^"]+)"/g)].map((match) => match[1]!);
};

describe("home search", () => {
  it.each([
    [
      "/used-evs",
      parseUsedEvFilters,
      {
        brandSlug: "demo",
        vehicleType: "CAR",
        city: "Pune",
        maxPriceInr: "950000",
      },
    ],
    ["/evs", parseFilters, { brandId: id, vehicleType: "CAR" }],
    [
      "/accessories",
      parseAccessoryFilters,
      { variantId: id, category: "cables" },
    ],
  ] as const)("submits only filters %s supports", (action, parse, values) => {
    expect(fields(action).sort()).toEqual(Object.keys(values).sort());
    expect(parse(values)).toMatchObject(
      action === "/used-evs" ? { city: "Pune", brandSlug: "demo" } : values,
    );
    // An untouched form sends every field empty and must still be valid.
    expect(
      parse(Object.fromEntries(fields(action).map((name) => [name, ""]))),
    ).not.toBeNull();
  });
});

describe("home search options", () => {
  // One catalogue page cannot list every model, and slugs repeat across brands.
  it("offers no model field", () => {
    expect(html).not.toContain('name="modelSlug"');
  });
});

describe("home previews", () => {
  it("shows a per-section error when its request failed", () => {
    const down = { kind: "unavailable" } as const;
    for (const node of [
      <UsedPreview key="u" result={down} />,
      <CataloguePreview key="c" result={down} />,
      <AccessoriesPreview key="a" result={down} />,
      <NewsPreview key="n" result={down} />,
    ])
      expect(renderToStaticMarkup(node)).toContain('role="alert"');
  });

  it("shows an honest empty state", () => {
    const empty = {
      kind: "ok",
      listings: [],
      models: [],
      products: [],
      items: [],
    } as never;
    for (const node of [
      <UsedPreview key="u" result={empty} />,
      <CataloguePreview key="c" result={empty} />,
      <AccessoriesPreview key="a" result={empty} />,
      <NewsPreview key="n" result={empty} />,
    ])
      expect(renderToStaticMarkup(node)).toContain('role="status"');
  });
});

describe("home shortcuts", () => {
  afterEach(() => vi.unstubAllEnvs());
  const soon = () =>
    renderToStaticMarkup(<Shortcuts />).split("Coming soon").length - 1;

  it("says charging and finance are coming soon only while they are off", () => {
    expect(soon()).toBe(2);
    vi.stubEnv("CHARGING_ENABLED", "true");
    expect(soon()).toBe(1);
    vi.stubEnv("FINANCE_LEADS_ENABLED", "true");
    expect(soon()).toBe(0);
  });

  it("promises no reviews", () => {
    expect(renderToStaticMarkup(<Shortcuts />)).not.toMatch(/reviews/i);
  });
});
