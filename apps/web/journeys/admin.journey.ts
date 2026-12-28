import { expect, test } from "@playwright/test";
import { as, audit, run } from "./people";

// An admin stocks an accessory, a buyer puts it in the cart. Nothing can be
// ordered: checkout is switched off in this stack.
const name = () => `DEMO charger ${run()}`;
const slug = () => `demo-charger-${run()}`;

test.describe("accessory", () => {
  test.describe.configure({ mode: "serial" });

  test("an admin creates, stocks and activates an accessory", async ({
    browser,
  }) => {
    const admin = await as(browser, "admin");
    const page = admin.page;
    await page.goto("/admin/products");
    await page.getByLabel("New category").fill(`DEMO charging ${run()}`);
    await page.getByRole("button", { name: "Add category" }).click();
    await expect(page.getByText("Category added.")).toBeVisible();

    await page.getByRole("button", { name: "New product" }).click();
    const form = page.getByRole("form", { name: "Product details" });
    await form.getByLabel("Name").fill(name());
    await form.getByLabel("Price (₹)").fill("1499");
    await form
      .getByLabel("Category")
      .selectOption({ label: `DEMO charging ${run()}` });
    await form.getByLabel("SKU").fill(`DEMO-${run()}`);
    await form.getByLabel("Web address").fill(slug());
    await form.getByLabel("Tax class").fill("DEMO");
    await form.getByLabel("Description").fill("DEMO accessory. Not for sale.");
    await form.getByLabel("Active").check();
    await form.getByRole("button", { name: "Create product" }).click();
    await expect(page.getByText("Product created.")).toBeVisible();

    await page.getByLabel("Units on hand").fill("5");
    await page.getByRole("button", { name: "Save stock" }).click();
    await expect(page.getByText("Stock saved.")).toBeVisible();
    await audit(page, "admin products");
    await admin.close();
  });

  test("a buyer adds it to the cart", async ({ browser }) => {
    const buyer = await as(browser, "buyer");
    const page = buyer.page;
    await page.goto(`/accessories/${slug()}`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(name());
    await audit(page, "accessory detail");
    await page.getByRole("button", { name: "Add to cart" }).click();
    await expect(
      page.getByText("This accessory is in your cart."),
    ).toBeVisible();
    await page.goto("/cart");
    await expect(page.getByRole("link", { name: name() })).toBeVisible();
    await audit(page, "cart");
    await page.goto("/account");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await audit(page, "account");
    await buyer.close();
  });
});

for (const [path, person] of [
  ["/admin/catalogue", "admin"],
  ["/admin/articles", "admin"],
  ["/admin/verifications", "admin"],
  ["/admin/products", "admin"],
  ["/admin/listings", "moderator"],
  ["/admin/dealers", "admin"],
  ["/admin/audit", "admin"],
] as const)
  test(`${path} meets the accessibility floor`, async ({ browser }) => {
    const staff = await as(browser, person);
    await staff.page.goto(path);
    await expect(staff.page.getByRole("heading", { level: 1 })).toBeVisible();
    // Signed in and loaded: no skeleton left.
    await expect(
      staff.page.getByRole("link", { name: "Manage session" }),
    ).toBeVisible();
    await expect(staff.page.getByText(/^Loading/)).toHaveCount(0);
    await audit(staff.page, path);
    await staff.close();
  });
