import { expect, test } from "@playwright/test";
import { approve, enquire, sell } from "./marketplace.steps";
import { as, audit, run } from "./people";

// Seller -> moderator -> buyer -> seller, on one fictional listing.
test.describe.configure({ mode: "serial" });

const city = () => `Demoville ${run()}`;
let listingPath = "";

test("a seller lists a vehicle through all nine steps", async ({ browser }) => {
  const seller = await as(browser, "seller");
  await seller.page.goto("/sell");
  await audit(seller.page, "seller workspace");
  await sell(seller.page, city(), true);
  await seller.close();
});

test("a moderator approves it", async ({ browser }) => {
  const moderator = await as(browser, "moderator");
  await approve(moderator.page, city());
  await moderator.close();
});

test("a buyer finds it, saves it and sends an enquiry", async ({ browser }) => {
  const buyer = await as(browser, "buyer");
  const page = buyer.page;
  await page.goto(`/used-evs?city=${encodeURIComponent(city())}`);
  await page.locator('main a[href^="/used-evs/"]').first().click();
  await expect(page).toHaveURL(/\/used-evs\/[a-z0-9-]+$/);
  listingPath = new URL(page.url()).pathname;
  await expect(page.getByRole("heading", { level: 1 })).toContainText("2024");
  await audit(page, "used EV detail");

  // Gallery by keyboard: arrows move along the thumbnails, buttons wrap round.
  const thumb = (n: number) =>
    page.getByRole("button", { name: new RegExp(`^Show photo ${n}:`) });
  const position = page.getByText(/^Photo \d of 2$/);
  for (const width of [375, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await page.reload();
    await thumb(1).focus();
    await page.keyboard.press("ArrowRight");
    await expect(thumb(2)).toBeFocused();
    await expect(position).toHaveText("Photo 2 of 2");
    await page.keyboard.press("ArrowRight");
    await expect(thumb(1)).toBeFocused();
    await page.keyboard.press("Shift+Tab");
    await expect(
      page.getByRole("button", { name: "Next photo" }),
    ).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(position).toHaveText("Photo 2 of 2");
    await page.keyboard.press("Shift+Tab");
    await expect(
      page.getByRole("button", { name: "Previous photo" }),
    ).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(position).toHaveText("Photo 1 of 2");
  }

  await page.getByRole("button", { name: /^save/i }).click();
  await enquire(page, "DEMO enquiry: is the vehicle still available?");

  await page.goto("/saved");
  await expect(page.getByText(city())).toBeVisible();
  await audit(page, "saved listings");

  await page.goto(listingPath);
  await page.getByRole("link", { name: "More from this seller" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Individual seller",
  );
  await audit(page, "seller profile");
  await buyer.close();
});

test("the seller sees the enquiry and acknowledges it", async ({ browser }) => {
  const seller = await as(browser, "seller");
  const page = seller.page;
  await page.goto("/seller/enquiries");
  await expect(
    page.getByText("DEMO enquiry: is the vehicle still available?"),
  ).toBeVisible();
  await audit(page, "seller enquiries");
  await page.getByRole("button", { name: "Mark in progress" }).click();
  await expect(
    page.getByRole("button", { name: "Mark in progress" }),
  ).toHaveCount(0);
  expect(listingPath).not.toBe("");
  await seller.close();
});

test("the buyer sees that the seller has seen it", async ({ browser }) => {
  const buyer = await as(browser, "buyer");
  const page = buyer.page;
  await page.goto("/account");
  const sent = page
    .getByRole("listitem")
    .filter({ hasText: "DEMO enquiry: is the vehicle still available?" });
  await expect(sent.getByText("Seller has seen it")).toBeVisible();
  await expect(
    sent.getByRole("link", { name: "View listing" }),
  ).toHaveAttribute("href", listingPath);
  await audit(page, "account sent enquiries");
  await buyer.close();
});
