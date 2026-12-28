import { expect, test } from "@playwright/test";
import { approve, enquire, openListing, sell } from "./marketplace.steps";
import { as, audit, emailOf, run } from "./people";

// Apply -> admin check -> dealer listing -> moderation -> enquiry -> mark sold
// -> invite.
test.describe.configure({ mode: "serial" });

const name = () => `DEMO Motors ${run()}`;
const city = () => `Dealerville ${run()}`;
const message = () => `DEMO dealer enquiry ${run()}`;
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

test("a buyer sees the dealer profile and sends an enquiry", async ({
  browser,
}) => {
  const buyer = await as(browser, "buyer");
  const page = buyer.page;
  const listing = await openListing(page, city());
  await page.getByRole("link", { name: "About this dealer" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(name());
  await audit(page, "dealer profile");
  await page.goto(listing);
  await enquire(page, message());
  await buyer.close();
});

test("the dealer works the enquiry and the contact goes away", async ({
  browser,
}) => {
  const dealer = await as(browser, "dealer");
  const page = dealer.page;
  await page.goto("/dealer");
  await page.getByRole("button", { name: "Leads", exact: true }).click();
  const lead = page.getByRole("listitem").filter({ hasText: message() });
  const contact = lead.getByRole("link", { name: `Email ${emailOf("buyer")}` });
  await expect(contact).toBeVisible();
  await lead.getByRole("button", { name: "Mark in progress" }).click();
  await expect(lead.getByText("In progress", { exact: true })).toBeVisible();
  await expect(contact).toBeVisible();
  await lead.getByRole("button", { name: "Close", exact: true }).click();
  await expect(lead.getByText("Closed", { exact: true })).toBeVisible();
  await expect(contact).toHaveCount(0);
  await dealer.close();
});

test("the dealer console shows it and marks it sold", async ({ browser }) => {
  const dealer = await as(browser, "dealer");
  const page = dealer.page;
  await page.goto("/dealer");
  // Scoped to the card: the status filter lists the same words.
  const card = page.getByRole("listitem").filter({ hasText: city() });
  await expect(card.getByText("PUBLISHED", { exact: true })).toBeVisible();
  await audit(page, "dealer inventory");
  for (const tab of ["Leads", "Team"]) {
    await page.getByRole("button", { name: tab, exact: true }).click();
    await expect(page.getByText(/^Loading/)).toHaveCount(0);
    await audit(page, `dealer ${tab}`);
  }
  await page.getByRole("button", { name: "Inventory", exact: true }).click();
  page.on("dialog", (dialog) => void dialog.accept());
  await page.getByRole("button", { name: "Mark sold" }).click();
  await expect(card.getByText("SOLD", { exact: true })).toBeVisible();
  await dealer.close();
});

// The editor joins: that account never sells or buys, so membership changes
// nothing for the other journeys.
test("an owner's invite works once", async ({ browser }) => {
  const owner = await as(browser, "dealer");
  await owner.page.goto("/dealer");
  await owner.page.getByRole("button", { name: "Team", exact: true }).click();
  await owner.page.getByRole("button", { name: "Create invite code" }).click();
  const code = await owner.page
    .getByRole("status")
    .filter({ hasText: "Give this code" })
    .locator("span")
    .innerText();
  await owner.close();

  const join = async (person: "editor" | "admin2") => {
    const second = await as(browser, person);
    await second.page.goto("/dealer");
    await second.page.getByLabel(/^Invite code/).fill(code);
    await second.page
      .getByRole("button", { name: "Join", exact: true })
      .click();
    return second;
  };
  const accepted = await join("editor");
  await expect(
    accepted.page.getByRole("region", { name: name() }),
  ).toBeVisible();
  await audit(accepted.page, "dealer joined");
  await accepted.close();

  const refused = await join("admin2");
  await expect(refused.page.getByText("Invite not found")).toBeVisible();
  await expect(refused.page.getByRole("region", { name: name() })).toHaveCount(
    0,
  );
  await refused.close();
});
