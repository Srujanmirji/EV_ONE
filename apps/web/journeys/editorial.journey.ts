import { expect, test, type Browser } from "@playwright/test";
import { as, audit, run, tabTo } from "./people";

// An editor writes, a different person approves, then corrects the live article.
test.describe.configure({ mode: "serial" });

const title = () => `DEMO article ${run()}`;
const slug = () => `demo-article-${run()}`;
const first = "DEMO summary as first published.";
const fixed = "DEMO summary after the correction.";
const note = "DEMO note: the summary changed.";

test("an editor drafts and submits an article", async ({ browser }) => {
  const editor = await as(browser, "editor");
  const page = editor.page;
  await page.goto("/admin/articles");
  await page.getByRole("button", { name: "New article" }).click();
  await page.getByLabel(/^Title/).fill(title());
  await page.getByLabel("Web address name").fill(slug());
  await page.getByLabel("Author name").fill("DEMO author");
  await page.getByLabel("Summary").fill(first);
  await page.getByLabel("Article text").fill("DEMO body. Not real reporting.");
  await page.getByRole("button", { name: "Add source" }).click();
  await page.getByLabel("Source title").fill("DEMO source");
  await page.getByLabel("Publisher").fill("DEMO publisher");
  await page.getByLabel(/Source address/).fill("https://example.com/demo");
  await page.getByLabel("Date checked").fill("2026-01-01");
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByText(/Draft saved\./)).toBeVisible();
  await page.getByRole("button", { name: "Submit for review" }).click();
  await expect(
    page.getByText("Submitted for a different admin to review."),
  ).toBeVisible();
  await audit(page, "article submitted");
  await editor.close();
});

/** By keyboard alone: tick the source check, then press Approve. */
async function approve(browser: Browser) {
  const admin = await as(browser, "admin");
  const page = admin.page;
  await page.goto("/admin/articles");
  await page.getByRole("button", { name: title() }).click();
  const checked = page.getByLabel(
    "I checked the text against its cited sources",
  );
  await tabTo(page, checked);
  await page.keyboard.press("Space");
  await expect(checked).toBeChecked();
  await tabTo(page, page.getByRole("button", { name: "Approve and publish" }));
  await page.keyboard.press("Enter");
  await expect(page.getByText("Review recorded.")).toBeVisible();
  await audit(page, "article review");
  await admin.close();
}

test("a different person approves it and readers see it", async ({
  browser,
}) => {
  await approve(browser);
  const reader = await as(browser, "buyer");
  await reader.page.goto(`/news/${slug()}`);
  await expect(reader.page.getByRole("heading", { level: 1 })).toHaveText(
    title(),
  );
  await expect(reader.page.getByText(first)).toBeVisible();
  await audit(reader.page, "news article");
  await reader.close();
});

test("a correction reaches readers only after approval", async ({
  browser,
}) => {
  const editor = await as(browser, "editor");
  const page = editor.page;
  await page.goto("/admin/articles");
  await page.getByRole("button", { name: title() }).click();
  await page.getByLabel("Summary").fill(fixed);
  await page.getByRole("button", { name: "Save correction" }).click();
  await expect(page.getByText(/Correction saved\./)).toBeVisible();
  await page.getByLabel(/^Correction note/).fill(note);
  await page.getByRole("button", { name: "Submit for review" }).click();
  await expect(
    page.getByText("Submitted for a different admin to review."),
  ).toBeVisible();
  await editor.close();

  const reader = await as(browser, "buyer");
  await reader.page.goto(`/news/${slug()}`);
  await expect(reader.page.getByText(first)).toBeVisible();
  await expect(reader.page.getByText(fixed)).toHaveCount(0);

  await approve(browser);
  await reader.page.reload();
  await expect(reader.page.getByText(fixed)).toBeVisible();
  await expect(reader.page.getByText(/Corrected/)).toBeVisible();
  await expect(reader.page.getByText(note)).toBeVisible();
  await audit(reader.page, "corrected article");
  await reader.page.goto("/news");
  await expect(reader.page.getByRole("link", { name: title() })).toBeVisible();
  await audit(reader.page, "news list");
  await reader.close();
});
