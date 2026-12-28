import { expect, test } from "@playwright/test";
import { audit } from "./people";

// Signed out (UI_UX.md accessibility floor). Seller and dealer profiles are
// scanned in the marketplace and dealer journeys, which create them.
for (const [path, status] of [
  ["/", 200],
  ["/login", 200],
  ["/accessories", 200],
  ["/terms", 200],
  ["/privacy", 200],
  ["/support", 200],
  ["/missing-page", 404],
] as const)
  test(`${path} meets the accessibility floor`, async ({ page }) => {
    const response = await page.goto(path);
    expect(response?.status()).toBe(status);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByText(/^Loading/)).toHaveCount(0);
    await audit(page, path);
  });
