import { readFileSync } from "node:fs";
import { expect, test, type Browser } from "@playwright/test";
import { enquire, openListing, publishListing } from "./marketplace.steps";
import { as, audit, emailOf, run, tabTo } from "./people";

// A buyer withdraws consent and downloads their data, then asks for deletion
// and an admin works the request. It is rejected so the account stays usable
// for the other journeys.
test.describe.configure({ mode: "serial" });

const city = () => `Withdrawville ${run()}`;
const message = () => `DEMO withdrawal enquiry ${run()}`;

/** Whether the seller's inbox still offers the buyer's address. */
async function sellerSeesContact(browser: Browser, seen: boolean) {
  const seller = await as(browser, "seller");
  await seller.page.goto("/seller/enquiries");
  const lead = seller.page.getByRole("listitem").filter({ hasText: message() });
  await expect(lead).toBeVisible();
  await expect(
    lead.getByRole("link", { name: `Email ${emailOf("buyer")}` }),
  ).toHaveCount(seen ? 1 : 0);
  await seller.close();
}

test("a buyer withdraws consent and the seller loses the contact", async ({
  browser,
}) => {
  test.setTimeout(600_000); // sells and publishes its own listing first
  await publishListing(browser, city());
  const buyer = await as(browser, "buyer");
  const page = buyer.page;
  await openListing(page, city());
  await enquire(page, message());
  await sellerSeesContact(browser, true);

  await page.goto("/account");
  // Other enquiries of this run are already closed.
  const consent = page
    .getByRole("listitem")
    .filter({ hasText: "Enquiry open" });
  await consent.getByRole("button", { name: "Withdraw consent" }).click();
  await page.getByRole("button", { name: "Withdraw", exact: true }).click();
  await expect(page.getByText(/enquiry was withdrawn\./)).toBeVisible();
  await audit(page, "consent withdrawn");
  await sellerSeesContact(browser, false);
  await buyer.close();
});

test("a buyer downloads their data", async ({ browser }) => {
  const buyer = await as(browser, "buyer");
  const page = buyer.page;
  await page.goto("/account");
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Download your data" }).click(),
  ]);
  expect(download.suggestedFilename()).toBe("evone-my-data.json");
  const file = readFileSync(await download.path(), "utf8");
  expect(() => JSON.parse(file)).not.toThrow();
  expect(file).toContain(message());
  await expect(page.getByText(/Your file was prepared\./)).toBeVisible();
  await buyer.close();
});

test("a user asks for their account to be deleted", async ({ browser }) => {
  const buyer = await as(browser, "buyer");
  const page = buyer.page;
  await page.goto("/account");
  await page.getByRole("button", { name: "Request account deletion" }).click();
  await page.getByRole("button", { name: "Send request" }).click();
  await expect(page.getByText(/Deletion requested on/)).toBeVisible();
  await audit(page, "account deletion requested");
  await buyer.close();
});

test("an admin marks it in progress, then rejects it", async ({ browser }) => {
  const admin = await as(browser, "admin");
  const page = admin.page;
  await page.goto("/admin/deletion-requests");
  const card = page.getByRole("listitem").filter({ hasText: emailOf("buyer") });
  await card.getByRole("button", { name: "Mark in progress" }).click();
  await expect(page.getByText("Marked in progress.")).toBeVisible();
  await audit(page, "deletion requests");

  // Rejecting needs a reason; by keyboard.
  const reject = card.getByRole("button", { name: "Reject" });
  await tabTo(page, reject);
  await page.keyboard.press("Enter");
  await expect(card.getByText(/Give a reason/)).toBeVisible();
  await card.getByLabel("Note").fill("DEMO journey: keeping the account.");
  await tabTo(page, reject);
  await page.keyboard.press("Enter");
  await expect(page.getByText("Request rejected.")).toBeVisible();
  await page.getByRole("button", { name: "Closed", exact: true }).click();
  await expect(card).toBeVisible();
  await admin.close();
});

test("the user sees the outcome", async ({ browser }) => {
  const buyer = await as(browser, "buyer");
  await buyer.page.goto("/account");
  await expect(buyer.page.getByText(/Your last request, from/)).toBeVisible();
  await buyer.close();
});
