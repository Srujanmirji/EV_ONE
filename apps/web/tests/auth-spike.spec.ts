import { expect, test } from "@playwright/test";

test("the old auth entry and token probe are unavailable in production", async ({
  page,
  request,
}) => {
  expect((await page.goto("/auth-spike"))?.status()).toBe(404);
  expect((await request.post("/auth-spike/verify")).status()).toBe(404);
  expect(await (await request.get("/sitemap.xml")).text()).not.toContain(
    "/auth-spike",
  );
});
