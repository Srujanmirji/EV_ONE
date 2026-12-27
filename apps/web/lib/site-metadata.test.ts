import { afterEach, describe, expect, it, vi } from "vitest";
import { sectionFor } from "./site";
import {
  PREVIEW_DISCLOSURE,
  previewMetadata,
  sectionMetadata,
} from "./site-metadata";

describe("previewMetadata", () => {
  it("keeps the preview out of search indexes", () => {
    expect(previewMetadata.robots).toEqual({ index: false, follow: false });
  });

  it("labels the site as a preview and brands every page title", () => {
    expect(previewMetadata.title.default).toMatch(/Preview$/);
    expect(previewMetadata.title.template).toBe("%s · EVONE");
  });

  it("gives each section its own title, description, canonical and noindex", () => {
    const meta = sectionMetadata(sectionFor("/evs"));
    expect(meta.title).toBe("Explore electric vehicles");
    expect(meta.alternates?.canonical).toBe("/evs");
    expect(meta.robots).toEqual({ index: false, follow: false });
  });

  it("discloses that discovery and transactions are unavailable", () => {
    expect(previewMetadata.description).toContain(PREVIEW_DISCLOSURE);
  });
});

const BRAND = { slug: "acme", name: "Acme" };

/** A fictional API: every record carries the given demo flag. */
const api = (isDemo: boolean) => async (request: Request) => {
  const path = new URL(request.url).pathname;
  const variant = { id: "v", slug: "base", name: "Base", isDemo, specs: {} };
  const model = {
    slug: "model",
    name: "Model",
    isDemo,
    brand: BRAND,
    variants: [variant],
  };
  if (path.includes("/used-evs/"))
    return Response.json({
      data: {
        slug: "listing",
        year: 2024,
        city: "Pune",
        odometerKm: 1,
        ownershipCount: 1,
        askingPricePaise: "100",
        isDemo,
        vehicle: { brand: BRAND, model: { ...model }, variant },
      },
    });
  if (path.includes("/variants/")) return Response.json({ data: variant });
  if (path.includes("/models/")) return Response.json({ data: model });
  return Response.json({ data: [] });
};

describe("vehicle pages follow the one indexing switch", () => {
  afterEach(() => {
    vi.doUnmock("./site");
    vi.resetModules();
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  const pages = [
    [
      "model",
      () => import("../app/evs/[brand]/[model]/page"),
      { brand: "acme", model: "model" },
    ],
    [
      "variant",
      () => import("../app/evs/[brand]/[model]/[variant]/page"),
      { brand: "acme", model: "model", variant: "base" },
    ],
    [
      "used listing",
      () => import("../app/used-evs/[slug]/page"),
      { slug: "listing" },
    ],
  ] as const;

  const robotsFor = async (
    load: (typeof pages)[number][1],
    params: object,
    indexing: boolean,
    fetch: (request: Request) => Promise<Response>,
  ) => {
    vi.resetModules();
    vi.doMock("./site", async (original) => ({
      ...(await original<typeof import("./site")>()),
      INDEXING_ENABLED: indexing,
    }));
    vi.stubEnv("API_BASE_URL", "http://127.0.0.1:4100");
    vi.stubGlobal("fetch", vi.fn(fetch));
    const { generateMetadata } = await load();
    const metadata = await generateMetadata({
      params: Promise.resolve(params) as never,
    });
    return metadata.robots;
  };

  const yes = { index: true, follow: true };
  const no = { index: false, follow: false };

  it.each(pages)("%s page", async (_name, load, params) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const down = async () => new Response("{}", { status: 500 });
    const missing = async () => new Response("{}", { status: 404 });

    expect(await robotsFor(load, params, true, api(false))).toEqual(yes);
    expect(await robotsFor(load, params, true, api(true))).toEqual(no);
    expect(await robotsFor(load, params, true, missing)).toEqual(no);
    expect(await robotsFor(load, params, true, down)).toEqual(no);
    expect(await robotsFor(load, params, false, api(false))).toEqual(no);
  });
});
