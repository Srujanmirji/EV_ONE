import { expect, test } from "@playwright/test";
import { approve, sell } from "./marketplace.steps";
import { as, audit, run } from "./people";

// Apply -> admin check -> dealer listing -> moderation -> mark sold.
test.describe.configure({ mode: "serial" });

const name = () => `DEMO Motors ${run()}`;
const city = () => `Dealerville ${run()}`;
const day = (offset: number) =>
  new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);

test("a dealer applies", async ({ browser }) => {
  const dealer = await as(browser, "dealer");
  const page = dealer.page;
  await page.goto("/dealer");
  await page.getByLabel("Legal trading name").fill(`${name()} Private Limited`);
  await page.getByLabel("Name buyers see").fill(name());
  await page.getByLabel(/^City/).fill(city());
  await page.getByLabel(/Business mobile number/).fill("9000000000");
  await page.getByRole("button", { name: "Send application" }).click();
  await expect(page.getByText("Waiting for review.")).toBeVisible();
  await audit(page, "dealer pending");
  await dealer.close();
});

test("an admin records the check and approves", async ({ browser }) => {
  const admin = await as(browser, "admin");
  const page = admin.page;
  await page.goto("/admin/dealers");
  const card = page.getByRole("listitem").filter({ hasText: name() });
  await card.getByLabel("What you checked").fill("DEMO document check");
  await card.getByLabel("Checked on").fill(day(-1));
  await card.getByLabel("Valid until").fill(day(30));
  await card.getByRole("button", { name: "Record check and approve" }).click();
  await expect(card.getByText("approved", { exact: true })).toBeVisible();
  await audit(page, "admin dealer review");
  await admin.close();
});

test("the dealer lists a vehicle and a moderator approves it", async ({
  browser,
}) => {
  const dealer = await as(browser, "dealer");
  // The second walk through the wizard is the phone-width keyboard pass.
  await dealer.page.setViewportSize({ width: 375, height: 812 });
  await dealer.page.goto("/sell");
  await dealer.page.getByLabel("Sell as").selectOption({ label: name() });
  await sell(dealer.page, city(), true);
  await dealer.close();

  const moderator = await as(browser, "moderator");
  await approve(moderator.page, city());
  await moderator.close();
});

test("the dealer console shows it and marks it sold", async ({ browser }) => {
  const dealer = await as(browser, "dealer");
  const page = dealer.page;
  await page.goto("/dealer");
  await expect(page.getByText("PUBLISHED")).toBeVisible();
  await audit(page, "dealer inventory");
  for (const tab of ["Leads", "Team"]) {
    await page.getByRole("button", { name: tab, exact: true }).click();
    await expect(page.getByText(/^Loading/)).toHaveCount(0);
    await audit(page, `dealer ${tab}`);
  }
  await page.getByRole("button", { name: "Inventory", exact: true }).click();
  page.on("dialog", (dialog) => void dialog.accept());
  await page.getByRole("button", { name: "Mark sold" }).click();
  await expect(page.getByText("SOLD", { exact: true })).toBeVisible();
  await dealer.close();
});
