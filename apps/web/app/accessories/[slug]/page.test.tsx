// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import AccessoryPage from "./page";

const checkout = vi.hoisted(() => ({ on: false }));
vi.mock("@/lib/checkout/config", () => ({
  checkoutEnabled: () => checkout.on,
}));
vi.mock("@/lib/cart/config", () => ({ cartEnabled: () => false }));
vi.mock("./product", () => ({
  readProduct: async () => ({
    kind: "ok",
    product: {
      slug: "demo-cable",
      name: "DEMO cable",
      description: "DEMO description",
      category: { name: "DEMO category" },
      isDemo: true,
      pricePaise: "100000",
      inStock: true,
      photos: [],
      vehicles: [],
    },
  }),
}));
afterEach(cleanup);

async function show(on: boolean) {
  checkout.on = on;
  render(
    await AccessoryPage({
      params: Promise.resolve({ slug: "demo-cable" }),
      searchParams: Promise.resolve({}),
    }),
  );
}

it("says nothing can be ordered while checkout is off", async () => {
  await show(false);
  expect(screen.getByText(/Nothing can be ordered yet/)).toBeTruthy();
});

it("does not say so once checkout is on", async () => {
  await show(true);
  expect(screen.getByText(/In stock/)).toBeTruthy();
  expect(screen.queryByText(/Nothing can be ordered yet/)).toBeNull();
});
