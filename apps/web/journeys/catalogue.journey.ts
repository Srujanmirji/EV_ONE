import { expect, test, type Browser } from "@playwright/test";
import { as, audit, run } from "./people";

// An editor drafts a fictional sourced model, a different admin sends it back,
// then approves it, and it is public as demo data. One admin then proposes a
// correction and an archive, and a second admin approves each (EV-022).
test.describe.configure({ mode: "serial" });

// Sorts after the seeded brands.
const brand = () => `ZZ DEMO Works ${run()}`;
const model = () => `DEMO Glide ${run()}`;
const reason = "DEMO review: check the battery figure.";
const note = "DEMO change: the published record needs updating.";
const publicPath = (variant: string) =>
  `/evs/zz-demo-works-${run()}/demo-glide-${run()}/${variant}`;

/** An admin's list starts on the review queue; pass a status to leave it. */
async function openDraft(
  browser: Browser,
  person: "editor" | "admin" | "admin2",
  kind = "New vehicle",
  status?: "PUBLISHED",
) {
  const staff = await as(browser, person);
  await staff.page.goto("/admin/catalogue");
  if (status)
    await staff.page.getByLabel("Status", { exact: true }).selectOption(status);
  // Corrections and archive requests share the model's name.
  await staff.page
    .getByRole("button", { name: model() })
    .filter({ hasText: kind })
    .click();
  await expect(
    staff.page.getByRole("heading", { level: 2, name: model() }),
  ).toBeVisible();
  return staff;
}

/** The public list, filtered to this run's brand once it exists. */
async function onEvs(browser: Browser, published: boolean) {
  const reader = await as(browser, "buyer");
  const page = reader.page;
  await page.goto("/evs");
  const filters = page.getByRole("complementary");
  const card = page.getByRole("listitem").filter({
    has: page.getByRole("link", { name: model(), exact: true }),
  });
  if (published) {
    await filters.getByLabel("Brand").selectOption({ label: brand() });
    await filters.getByRole("button", { name: "Apply filters" }).click();
    await expect(page).toHaveURL(/brandId=/);
    await expect(card.getByText("Demo data")).toBeVisible();
    await audit(page, "published model on /evs");
  } else {
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(filters.getByRole("option", { name: brand() })).toHaveCount(0);
    await expect(card).toHaveCount(0);
  }
  await reader.close();
}

test("an editor drafts and submits a sourced model", async ({ browser }) => {
  const editor = await as(browser, "editor");
  const page = editor.page;
  await page.goto("/admin/catalogue");
  await page.getByRole("button", { name: "New draft" }).click();
  await page.getByLabel(/^Brand name/).fill(brand());
  await page.getByLabel(/^Brand slug/).fill(`zz-demo-works-${run()}`);
  await page.getByLabel(/^Model name/).fill(model());
  await page.getByLabel(/^Model slug/).fill(`demo-glide-${run()}`);
  await page.getByLabel(/^Variant name/).fill("DEMO Standard");
  await page.getByLabel(/^Variant slug/).fill("demo-standard");
  await page.getByLabel("Battery (kWh)").fill("3");
  await page.getByText("Battery citation").click();
  await page
    .getByLabel("Battery source URL")
    .fill("https://example.test/demo-specs");
  await page.getByLabel("Battery cited wording").fill("DEMO 3 kWh");
  // A second variant, with nothing to cite, so one can be archived later.
  await page.getByRole("button", { name: "Add variant" }).click();
  const second = page.getByRole("group", { name: "Variant 2", exact: true });
  await second.getByLabel(/^Variant name/).fill("DEMO Plus");
  await second.getByLabel(/^Variant slug/).fill("demo-plus");
  await audit(page, "catalogue draft form");
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByText(/Draft saved\./)).toBeVisible();
  await page.getByRole("button", { name: "Submit for review" }).click();
  await expect(
    page.getByText("Submitted for a different admin to review."),
  ).toBeVisible();
  await editor.close();
});

test("an admin asks for changes and nothing is public", async ({ browser }) => {
  const admin = await openDraft(browser, "admin");
  const page = admin.page;
  await audit(page, "catalogue review form");
  await page.getByLabel(/^Reason for requesting changes/).fill(reason);
  await page.getByRole("button", { name: "Request changes" }).click();
  await expect(page.getByText("Review recorded.")).toBeVisible();
  await admin.close();
  await onEvs(browser, false);
});

test("the editor resubmits and the admin approves", async ({ browser }) => {
  const editor = await openDraft(browser, "editor");
  await expect(
    editor.page.getByText(`Changes requested: ${reason}`),
  ).toBeVisible();
  await editor.page.getByRole("button", { name: "Save draft" }).click();
  await expect(editor.page.getByText(/Draft saved\./)).toBeVisible();
  await editor.page.getByRole("button", { name: "Submit for review" }).click();
  await expect(
    editor.page.getByText("Submitted for a different admin to review."),
  ).toBeVisible();
  await editor.close();

  const admin = await openDraft(browser, "admin");
  await admin.page
    .getByLabel("I reviewed the cited sources and every stated specification")
    .check();
  await admin.page.getByRole("button", { name: "Approve and publish" }).click();
  await expect(admin.page.getByText("Review recorded.")).toBeVisible();
  await admin.close();
  await onEvs(browser, true);
});

test("an admin corrects the battery and a second admin approves", async ({
  browser,
}) => {
  const admin = await openDraft(browser, "admin", "New vehicle", "PUBLISHED");
  const page = admin.page;
  await page.getByLabel(/^Note for the reviewer/).fill(note);
  await audit(page, "catalogue change form");
  await page.getByRole("button", { name: "Start correction" }).click();
  await expect(page.getByText(/Correction started\./)).toBeVisible();
  // Published variants are listed by slug, so "demo-standard" is now second.
  const standard = page.getByRole("group", { name: "Variant 2", exact: true });
  await standard.getByLabel("Battery (kWh)").fill("4");
  await standard.getByLabel("Battery cited wording").fill("DEMO 4 kWh");
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByText(/Draft saved\./)).toBeVisible();
  await expect(page.getByText("Variant 2 Battery (kWh)")).toBeVisible();
  await audit(page, "catalogue before and after");
  await page.getByRole("button", { name: "Submit for review" }).click();
  await expect(
    page.getByText("Submitted for a different admin to review."),
  ).toBeVisible();
  await admin.close();

  const reviewer = await openDraft(browser, "admin2", "Correction");
  await reviewer.page
    .getByLabel("I reviewed the cited sources and every stated specification")
    .check();
  await reviewer.page
    .getByRole("button", { name: "Approve and publish correction" })
    .click();
  await expect(reviewer.page.getByText("Review recorded.")).toBeVisible();
  await reviewer.close();

  const reader = await as(browser, "buyer");
  await reader.page.goto(publicPath("demo-standard"));
  await expect(reader.page.getByText("4 kWh", { exact: true })).toBeVisible();
  await reader.close();
});

test("an admin archives a variant and a second admin approves", async ({
  browser,
}) => {
  const admin = await openDraft(browser, "admin", "New vehicle", "PUBLISHED");
  const page = admin.page;
  await page.getByLabel("Change type").selectOption("ARCHIVE_VARIANT");
  await page
    .getByLabel("Variant to archive")
    .selectOption({ label: "DEMO Plus" });
  await page.getByLabel(/^Note for the reviewer/).fill(note);
  await page.getByRole("button", { name: "Start archive request" }).click();
  await expect(page.getByText(/Archive request started\./)).toBeVisible();
  await page.getByRole("button", { name: "Submit for review" }).click();
  await expect(
    page.getByText("Submitted for a different admin to review."),
  ).toBeVisible();
  await admin.close();

  const reviewer = await openDraft(browser, "admin2", "Archive request");
  await audit(reviewer.page, "catalogue archive review");
  await reviewer.page
    .getByLabel("I checked that this variant should no longer be public")
    .check();
  await reviewer.page
    .getByRole("button", { name: "Approve and archive" })
    .click();
  await expect(reviewer.page.getByText("Review recorded.")).toBeVisible();
  await reviewer.close();

  const reader = await as(browser, "buyer");
  const gone = await reader.page.goto(publicPath("demo-plus"));
  expect(gone?.status()).toBe(404);
  const kept = await reader.page.goto(publicPath("demo-standard"));
  expect(kept?.status()).toBe(200);
  await reader.close();
});
