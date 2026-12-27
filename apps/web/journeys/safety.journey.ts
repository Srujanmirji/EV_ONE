import { expect, test } from "@playwright/test";
import { openListing, publishListing } from "./marketplace.steps";
import { as, audit, run } from "./people";

// Buyer reports a listing -> moderator takes it down -> the page is gone
// (EV-078). It uses its own listing.
test("a reported listing is taken down", async ({ browser }) => {
  test.setTimeout(600_000); // sells and publishes its own listing first
  const city = `Safetyville ${run()}`;
  const note = `DEMO report ${run()}: not a real problem.`;
  await publishListing(browser, city);

  const buyer = await as(browser, "buyer");
  const listing = await openListing(buyer.page, city);
  await buyer.page.getByText("Report this listing").click();
  await buyer.page.getByLabel(/^Details/).fill(note);
  await audit(buyer.page, "report form");
  await buyer.page.getByRole("button", { name: "Send report" }).click();
  await expect(
    buyer.page.getByText("Report sent. Our team will check it."),
  ).toBeVisible();

  const moderator = await as(browser, "moderator");
  const page = moderator.page;
  await page.goto("/admin/listing-reports");
  const report = page.getByRole("listitem").filter({ hasText: note });
  // Open reports are oldest first and paged; earlier local runs may fill page one.
  const older = page.getByRole("button", { name: "Next page" });
  await expect(report.or(older).first()).toBeVisible();
  while (!(await report.isVisible())) {
    await Promise.all([
      page.waitForResponse("**/admin/listing-reports/api**"),
      older.click(),
    ]);
  }
  await audit(page, "listing reports queue");
  await report.getByRole("link", { name: "Open in listing review" }).click();
  await page.getByLabel(/^Reason for taking it down/).fill("DEMO take-down.");
  await audit(page, "take-down form");
  await page.getByRole("button", { name: "Take down listing" }).click();
  await page.getByRole("button", { name: "Confirm take-down" }).click();
  await expect(
    page.getByText("Listing taken down. Buyers can no longer see it."),
  ).toBeVisible();
  await moderator.close();

  const gone = await buyer.page.goto(listing);
  expect(gone?.status()).toBe(404);
  await buyer.close();
});
