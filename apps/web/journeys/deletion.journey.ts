import { expect, test } from "@playwright/test";
import { as, audit, emailOf, tabTo } from "./people";

// A user asks for deletion, an admin works the request. It is rejected so the
// account stays usable for the other journeys.
test.describe.configure({ mode: "serial" });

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
