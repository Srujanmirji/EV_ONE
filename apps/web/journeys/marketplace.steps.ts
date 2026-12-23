import { expect, type Page } from "@playwright/test";
import { audit, picture, tabTo } from "./people";

/** Walks the nine steps, from an empty draft to submitted. */
export async function sell(page: Page, at: string, check = false) {
  const heading = (name: string) =>
    expect(page.getByRole("heading", { level: 2, name })).toBeFocused();
  const see = async (name: string) => {
    await heading(name);
    if (check) await audit(page, `wizard ${name}`);
  };
  // The audited run moves on by keyboard alone.
  const press = async (name: string) => {
    const button = page.getByRole("button", { name });
    if (!check) return button.click();
    await tabTo(page, button);
    await page.keyboard.press("Enter");
  };
  const onwards = () => press("Save and continue");
  // Continuing with nothing filled in: the summary takes focus and passes.
  const refused = async (step: string) => {
    if (!check) return;
    await onwards();
    await expect(
      page
        .getByRole("alert")
        .filter({ hasText: /Check the highlighted|Add at least one/ }),
    ).toBeFocused();
    await audit(page, `wizard ${step} errors`);
  };

  await page.getByRole("button", { name: "Start a draft" }).click();
  await see("Vehicle type");
  await refused("Vehicle type");
  await page.getByLabel("Vehicle type").selectOption("CAR");
  await onwards();

  await see("Model & variant");
  await refused("Model & variant");
  const brand = page.getByLabel("Brand");
  await expect(brand.locator("option")).not.toHaveCount(1);
  await brand.selectOption({ index: 1 });
  const model = page.getByLabel("Model", { exact: true });
  await expect(model.locator("option", { hasText: "Urban Hatch" })).toHaveCount(
    1,
  );
  await model.selectOption("urban-hatch");
  const variant = page.getByLabel("Variant");
  await expect(variant).toBeEnabled();
  await variant.selectOption({ index: 1 });
  await onwards();

  await see("Year & kilometres");
  await refused("Year & kilometres");
  await page.getByLabel("Model year").fill("2024");
  await page.getByLabel("Kilometres travelled").fill("12000");
  await onwards();

  await see("Condition & ownership");
  await refused("Condition & ownership");
  await page.getByLabel("Number of owners").fill("1");
  await page
    .getByLabel("Known condition and history")
    .fill("DEMO listing. No known faults.");
  await onwards();

  await see("Photos");
  await refused("Photos");
  await page.getByLabel("Describe the next photo").fill("DEMO front view");
  await page
    .getByLabel("Upload a vehicle photo")
    .setInputFiles(await picture(page));
  await expect(
    page.getByRole("img", { name: "DEMO front view" }),
  ).toBeVisible();
  if (check) {
    // A second photo, so the public gallery has something to move between.
    await page.getByLabel("Describe the next photo").fill("DEMO side view");
    await page
      .getByLabel("Upload a vehicle photo")
      .setInputFiles(await picture(page));
    await expect(
      page.getByRole("img", { name: "DEMO side view" }),
    ).toBeVisible();
    await audit(page, "wizard photos added");
  }
  await onwards();

  await see("Asking price");
  await refused("Asking price");
  await page.getByLabel("Asking price (₹)").fill("850000");
  await onwards();

  await see("Seller & privacy");
  await refused("Seller & privacy");
  await page.getByLabel("Vehicle city").fill(at);
  await page.getByRole("checkbox").check();
  await onwards();

  await see("Private preview");
  await onwards();

  await see("Submit");
  await press("Submit for moderation");
  await expect(page.getByText("Submitted for moderation.")).toBeVisible();
  if (check) await audit(page, "wizard submitted");
}

export async function approve(page: Page, at: string) {
  await page.goto("/admin/listings");
  const queued = page
    .getByRole("region", { name: "Review queue" })
    .getByRole("button", { name: new RegExp(at) });
  // The queue is oldest first and paged; earlier local runs may fill page one.
  const older = page.getByRole("button", { name: "Next page" });
  await expect(queued.or(older).first()).toBeVisible();
  while (!(await queued.isVisible())) {
    await Promise.all([
      page.waitForResponse("**/admin/listings/api**"),
      older.click(),
    ]);
  }
  await queued.click();
  await expect(page.getByText("DEMO listing. No known faults.")).toBeVisible();
  await audit(page, "admin listing review");
  await page.getByRole("button", { name: "Approve and publish" }).click();
  await expect(page.getByText("Listing approved and published.")).toBeVisible();
}
