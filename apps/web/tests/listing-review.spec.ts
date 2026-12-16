import { expect, test } from "@playwright/test";

test("listing review and its gateway stay unavailable in production", async ({
  page,
  request,
}) => {
  const response = await page.goto("/admin/listings");
  expect(response?.status()).toBe(404);
  await expect(
    page.getByRole("heading", { name: "Listing review" }),
  ).toHaveCount(0);
  const api = await request.get("/admin/listings/api");
  expect(api.status()).toBe(404);
  expect(api.headers()["cache-control"]).toBe("no-store");
});
