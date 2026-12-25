import { expect, test } from "@playwright/test";

test("a short news list keeps the footer below the fold", async ({ page }) => {
  // The loading state fills the screen, so a shorter page pulls the footer up.
  await page.goto("/news");
  await expect(
    page.getByRole("navigation", { name: "Article type" }),
  ).toBeVisible();
  const top = await page
    .locator("footer")
    .evaluate((el) => el.getBoundingClientRect().top);
  expect(top).toBeGreaterThanOrEqual(page.viewportSize()!.height);
});
