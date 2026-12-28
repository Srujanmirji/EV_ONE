import { expect, it, vi } from "vitest";
import { generateMetadata } from "./page";

// Publishing switched on, so that only the record decides.
vi.mock("@/lib/site", async (actual) => ({
  ...(await actual<typeof import("@/lib/site")>()),
  INDEXING_ENABLED: true,
}));
const read = vi.hoisted(() => vi.fn());
vi.mock("./product", () => ({ readProduct: read }));

const product = (isDemo: boolean) => ({
  kind: "ok",
  product: { name: "DEMO cable", description: "DEMO description", isDemo },
});

it.each([
  ["a real product", product(false), true],
  ["a demo product", product(true), false],
  ["an unavailable product", { kind: "unavailable" }, false],
])("sets indexing for %s", async (_, result, index) => {
  read.mockResolvedValue(result);
  const meta = await generateMetadata({
    params: Promise.resolve({ slug: "demo" }),
    searchParams: Promise.resolve({}),
  });
  expect(meta.robots).toEqual({ index, follow: index });
});
