import { fireEvent, render, screen } from "@testing-library/react-native";
import { useLocalSearchParams } from "expo-router";
import type { ComponentType } from "react";
import EvsScreen from "../src/app/(tabs)/evs";
import HomeScreen from "../src/app/(tabs)/index";
import ShopScreen from "../src/app/(tabs)/shop";
import UsedEvsScreen from "../src/app/(tabs)/used";
import AccessoryScreen from "../src/app/accessories/[slug]";
import CalculatorScreen from "../src/app/calculator";
import ModelScreen from "../src/app/evs/[brand]/[model]";
import ArticleScreen from "../src/app/news/[slug]";
import UsedEvScreen from "../src/app/used-evs/[slug]";
import VariantScreen from "../src/app/variants/[id]";
import * as api from "../src/lib/api";

jest.mock("expo-router", () => ({
  router: { push: jest.fn(), navigate: jest.fn() },
  useLocalSearchParams: jest.fn(),
}));
beforeEach(() => {
  jest.mocked(useLocalSearchParams).mockReturnValue({
    slug: "demo",
    brand: "demo-brand",
    model: "demo-model",
    id: "demo-id",
  });
});
afterEach(() => jest.restoreAllMocks());

const brand = { id: "b", slug: "demo-brand", name: "Demo Brand" };
const specs = {
  batteryKwh: 40,
  claimedRange: null,
  motorKw: null,
  chargingAcKw: null,
  chargingDcKw: null,
  warrantyText: null,
};
const variant = {
  id: "v",
  slug: "demo-variant",
  name: "Demo Variant",
  isDemo: true,
  specs,
};
const model = {
  id: "m",
  slug: "demo-model",
  name: "Demo Model",
  vehicleType: "CAR" as const,
  availability: "AVAILABLE" as const,
  releaseDate: null,
  isDemo: true,
  brand,
  specSummary: { batteryKwh: null, claimedRanges: [] },
};
const listingSummary = {
  id: "l",
  slug: "demo",
  year: 2024,
  odometerKm: 1000,
  city: "Demo City",
  askingPricePaise: "10000000",
  ownershipCount: 1,
  isDemo: true,
  publishedAt: "2026-12-01T00:00:00.000Z",
  sellerType: "INDIVIDUAL_OWNER" as const,
  photoCount: 1,
  vehicle: {
    brand,
    model: { slug: model.slug, name: model.name, vehicleType: "CAR" as const },
    variant: { id: "v", slug: variant.slug, name: variant.name, specs },
  },
};
const product = {
  id: "p",
  slug: "demo",
  name: "Demo Cable",
  pricePaise: "100000",
  inStock: true,
  isDemo: true,
};

interface Detail {
  name: string;
  Screen: ComponentType;
  loading: string;
  title: string;
  mock: () => jest.SpyInstance;
  data: unknown;
}

const details: Detail[] = [
  {
    name: "used EV",
    Screen: UsedEvScreen,
    loading: "Loading listing",
    title: "2024 Demo Model Demo Variant",
    mock: () => jest.spyOn(api, "getListing"),
    data: {
      ...listingSummary,
      conditionNotes: "Demo notes",
      media: [],
      sources: [],
      badges: [],
      sellerProfile: { kind: "SELLER", id: "s" },
    },
  },
  {
    name: "model",
    Screen: ModelScreen,
    loading: "Loading model",
    title: "Demo Model",
    mock: () => jest.spyOn(api, "getModel"),
    data: { ...model, variants: [variant] },
  },
  {
    name: "variant",
    Screen: VariantScreen,
    loading: "Loading specifications",
    title: "Demo Model Demo Variant",
    mock: () => jest.spyOn(api, "getVariant"),
    data: { ...variant, model, sources: [] },
  },
  {
    name: "accessory",
    Screen: AccessoryScreen,
    loading: "Loading accessory",
    title: "Demo Cable",
    mock: () => jest.spyOn(api, "getProduct"),
    data: {
      ...product,
      description: "Demo description",
      category: { slug: "demo", name: "Demo category" },
      fit: null,
      vehicles: [],
      photos: [],
    },
  },
  {
    name: "article",
    Screen: ArticleScreen,
    loading: "Loading article",
    title: "Demo article",
    mock: () => jest.spyOn(api, "getArticle"),
    data: {
      slug: "demo",
      title: "Demo article",
      category: "NEWS",
      byline: "Demo desk",
      publishedAt: "2026-12-01T00:00:00.000Z",
      correctedAt: null,
      isDemo: true,
      body: "Demo body",
      citations: [],
    },
  },
];

describe.each(details)(
  "$name screen",
  ({ Screen, loading, title, mock, data }) => {
    it("shows loading, then the record marked as demo data", async () => {
      let resolve!: (value: unknown) => void;
      mock().mockReturnValue(new Promise((r) => (resolve = r)));
      await render(<Screen />);
      expect(screen.getByText(loading)).toBeTruthy();
      resolve(data);
      expect(await screen.findByRole("header", { name: title })).toBeTruthy();
      expect(screen.getAllByText("Demo data").length).toBeGreaterThan(0);
    });

    it("shows an error and retries", async () => {
      mock()
        .mockRejectedValueOnce(new Error("Could not reach EVONE."))
        .mockResolvedValueOnce(data);
      await render(<Screen />);
      await fireEvent.press(
        await screen.findByRole("button", { name: "Try again" }),
      );
      expect(await screen.findByRole("header", { name: title })).toBeTruthy();
    });

    it("says not found, with nothing to retry", async () => {
      mock().mockRejectedValue(new api.NotFoundError("This is not available."));
      await render(<Screen />);
      expect(
        await screen.findByRole("header", { name: "Not found" }),
      ).toBeTruthy();
      expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
    });
  },
);

it("shows what a correction changed", async () => {
  jest.spyOn(api, "getArticle").mockResolvedValue({
    ...(details.find((detail) => detail.name === "article")!.data as object),
    correctedAt: "2026-12-02T00:00:00.000Z",
    correctionNote: "DEMO: the range figure was wrong.",
  } as never);
  await render(<ArticleScreen />);
  expect(
    await screen.findByText("Correction: DEMO: the range figure was wrong."),
  ).toBeTruthy();
});

it("says when a model has no variants", async () => {
  jest
    .spyOn(api, "getModel")
    .mockResolvedValue({ ...model, variants: [] } as never);
  await render(<ModelScreen />);
  expect(await screen.findByText("No variants yet")).toBeTruthy();
});

const lists = [
  {
    name: "EV catalogue",
    Screen: EvsScreen,
    mock: () => jest.spyOn(api, "listModels") as jest.SpyInstance,
    item: model,
    link: /Demo Brand Demo Model/,
    empty: "No matching models",
  },
  {
    name: "used EV",
    Screen: UsedEvsScreen,
    mock: () => jest.spyOn(api, "listListings") as jest.SpyInstance,
    item: listingSummary,
    link: /2024 Demo Brand Demo Model/,
    empty: "No matching used EVs",
  },
  {
    name: "accessory",
    Screen: ShopScreen,
    mock: () => jest.spyOn(api, "listProducts") as jest.SpyInstance,
    item: { ...product, category: "Demo category", fit: null },
    link: /Demo Cable/,
    empty: "No accessories",
  },
];

describe.each(lists)("$name list", ({ Screen, mock, item, link, empty }) => {
  const page = (items: unknown[]) => ({
    items,
    next: null,
    categories: [],
    vehicles: [],
  });
  beforeEach(() => {
    jest.spyOn(api, "listBrands").mockResolvedValue([]);
  });

  it("shows loading, then the records", async () => {
    let resolve!: (value: unknown) => void;
    mock().mockReturnValue(new Promise((r) => (resolve = r)));
    await render(<Screen />);
    expect(screen.getByText(/^Loading /)).toBeTruthy();
    resolve(page([item]));
    expect(await screen.findByRole("link", { name: link })).toBeTruthy();
  });

  it("shows an empty state", async () => {
    mock().mockResolvedValue(page([]));
    await render(<Screen />);
    expect(await screen.findByRole("header", { name: empty })).toBeTruthy();
  });

  it("shows an error and retries", async () => {
    mock()
      .mockRejectedValueOnce(new Error("Could not reach EVONE."))
      .mockResolvedValueOnce(page([item]));
    await render(<Screen />);
    await fireEvent.press(
      await screen.findByRole("button", { name: "Try again" }),
    );
    expect(await screen.findByRole("link", { name: link })).toBeTruthy();
  });
});

describe("home screen", () => {
  const none = { items: [], next: null, categories: [], vehicles: [] };
  const mockHome = () => ({
    used: jest.spyOn(api, "listListings").mockResolvedValue(none),
    models: jest.spyOn(api, "listModels").mockResolvedValue(none),
    products: jest.spyOn(api, "listProducts").mockResolvedValue(none),
    news: jest.spyOn(api, "listArticles").mockResolvedValue(none),
  });

  it("shows loading, then each section's empty state", async () => {
    mockHome();
    jest.spyOn(api, "listArticles").mockReturnValueOnce(new Promise(() => {}));
    await render(<HomeScreen />);
    expect(screen.getByText("Loading News")).toBeTruthy();
    expect(await screen.findByText("No used EVs are listed yet.")).toBeTruthy();
    expect(screen.getByText("No models are published yet.")).toBeTruthy();
    expect(screen.getByText("No accessories are published yet.")).toBeTruthy();
  });

  it("shows records and promises no reviews section", async () => {
    mockHome().used.mockResolvedValue({ items: [listingSummary], next: null });
    await render(<HomeScreen />);
    expect(
      await screen.findByRole("link", { name: /2024 Demo Brand Demo Model/ }),
    ).toBeTruthy();
    expect(screen.getByRole("header", { name: "News" })).toBeTruthy();
    expect(screen.queryByText(/reviews/i)).toBeNull();
  });

  it("retries one failed section on its own", async () => {
    const home = mockHome();
    home.news
      .mockRejectedValueOnce(new Error("Could not reach EVONE."))
      .mockResolvedValueOnce(none);
    await render(<HomeScreen />);
    await fireEvent.press(
      await screen.findByRole("button", { name: "Try again" }),
    );
    expect(
      await screen.findByText("No articles are published yet."),
    ).toBeTruthy();
    expect(home.used).toHaveBeenCalledTimes(1);
  });
});

it("shows a calculator API error, then the estimate on retry", async () => {
  jest
    .spyOn(api, "estimateSavings")
    .mockRejectedValueOnce(new Error("Could not reach EVONE."))
    .mockResolvedValueOnce({
      annualEnergySavingsPaise: 1200,
      monthlyEnergySavingsPaise: 100,
      iceMonthlyCostPaise: 300,
      evMonthlyCostPaise: 200,
      iceAnnualCostPaise: 3600,
      evAnnualCostPaise: 2400,
      estimatedPaybackMonths: null,
    } as never);
  await render(<CalculatorScreen />);
  await fireEvent.press(
    screen.getByRole("button", { name: "Load illustrative example" }),
  );
  await fireEvent.press(
    screen.getByRole("button", { name: "Calculate estimate" }),
  );
  await fireEvent.press(
    await screen.findByRole("button", { name: "Try again" }),
  );
  expect(
    await screen.findByText("Estimated energy savings per year"),
  ).toBeTruthy();
});
