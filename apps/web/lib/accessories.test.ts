import { expect, it, vi } from "vitest";
import { accessoriesHref, loadAccessories, loadAccessory } from "./accessories";

const variantId = "27b7105e-4772-4827-b8a8-04b481e98d22";
const data = {
  products: [],
  nextCursor: null,
  categories: [{ slug: "cables", name: "DEMO Cables" }],
  vehicles: [],
};
const options = (response: () => Promise<Response>) => {
  const fetch = vi.fn<typeof globalThis.fetch>().mockImplementation(response);
  return { apiOrigin: "http://api.test", fetch };
};
const json =
  (body: unknown, status = 200) =>
  () =>
    Promise.resolve(Response.json(body, { status }));

it("passes the chosen category and vehicle to the API", async () => {
  const opts = options(json({ data, meta: { requestId: "t" } }));
  const result = await loadAccessories({ category: "cables", variantId }, opts);
  expect(result.kind).toBe("ok");
  const url = new URL((opts.fetch.mock.calls[0]![0] as Request).url);
  expect(url.searchParams.get("category")).toBe("cables");
  expect(url.searchParams.get("variantId")).toBe(variantId);
});

it.each([{ variantId: "not-a-uuid" }, { category: "Not A Slug" }])(
  "treats %o as invalid without calling the API",
  async (params) => {
    const opts = options(json({}));
    expect((await loadAccessories(params, opts)).kind).toBe("invalid-filters");
    expect(opts.fetch).not.toHaveBeenCalled();
  },
);

it("treats an API 400 as invalid filters", async () => {
  const opts = options(json({}, 400));
  expect((await loadAccessories({ variantId }, opts)).kind).toBe(
    "invalid-filters",
  );
});

it("is unavailable when the API cannot be reached", async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  const opts = options(() => Promise.reject(new Error("offline")));
  expect((await loadAccessories({}, opts)).kind).toBe("unavailable");
});

it("builds links that keep the filters", () => {
  expect(accessoriesHref({})).toBe("/accessories");
  expect(accessoriesHref({ category: "cables", variantId })).toBe(
    `/accessories?category=cables&variantId=${variantId}`,
  );
});

it("lowercases the vehicle id so it matches the dropdown", async () => {
  const opts = options(json({ data, meta: { requestId: "t" } }));
  const result = await loadAccessories(
    { variantId: variantId.toUpperCase() },
    opts,
  );
  expect(result).toMatchObject({ kind: "ok", filters: { variantId } });
});

it("treats a category that is no longer listed as invalid", async () => {
  const opts = options(json({ data, meta: { requestId: "t" } }));
  expect((await loadAccessories({ category: "gone" }, opts)).kind).toBe(
    "invalid-filters",
  );
});

const detail = {
  id: variantId,
  slug: "demo-cable",
  name: "DEMO cable",
  description: "DEMO synthetic product.",
  pricePaise: "149950",
  category: { slug: "cables", name: "DEMO Cables" },
  inStock: true,
  isDemo: true,
  fit: null,
  vehicles: [],
};

it("falls back to no verdict when the linked vehicle is no longer listed", async () => {
  const opts = options(json({}));
  opts.fetch
    .mockResolvedValueOnce(Response.json({}, { status: 400 }))
    .mockResolvedValueOnce(
      Response.json({ data: detail, meta: { requestId: "t" } }),
    );
  expect(await loadAccessory("demo-cable", variantId, opts)).toMatchObject({
    kind: "ok",
    unknownVehicle: true,
    product: { fit: null },
  });
});

it("says so when a malformed vehicle id is in the link", async () => {
  const opts = options(json({ data: detail, meta: { requestId: "t" } }));
  expect(await loadAccessory("demo-cable", "nope", opts)).toMatchObject({
    kind: "ok",
    unknownVehicle: true,
  });
});

it("is not found for a 404 and for a slug that cannot exist", async () => {
  expect(
    (await loadAccessory("gone", undefined, options(json({}, 404)))).kind,
  ).toBe("not-found");
  expect(
    (await loadAccessory("Not A Slug", undefined, options(json({})))).kind,
  ).toBe("not-found");
});
