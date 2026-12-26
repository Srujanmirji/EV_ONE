import { generateKeyPairSync, randomUUID, sign } from "node:crypto";
import { expect, test } from "@playwright/test";
import { approve, sell } from "./marketplace.steps";
import { as, audit, run, tabTo } from "./people";

// Partner registered -> signed report -> second admin approves -> badge shows
// -> revoked -> badge gone (EV-033).
test("a signed battery report puts a badge on a listing", async ({
  browser,
}) => {
  test.setTimeout(600_000); // sells and publishes its own listing first
  const city = `Badgeville ${run()}`;
  const partnerName = `DEMO Inspectors ${run()}`;
  // Generated per run, so no key is committed.
  const keys = generateKeyPairSync("ed25519");

  const seller = await as(browser, "seller");
  await seller.page.goto("/sell");
  await sell(seller.page, city);
  await seller.close();
  const moderator = await as(browser, "moderator");
  await approve(moderator.page, city);
  await moderator.close();

  const reader = await as(browser, "buyer");
  await reader.page.goto(`/used-evs?city=${encodeURIComponent(city)}`);
  await reader.page.locator('main a[href^="/used-evs/"]').first().click();
  await reader.page.waitForURL(/\/used-evs\/[^/?]+$/);
  const slug = new URL(reader.page.url()).pathname.split("/").pop()!;
  const badge = reader.page.getByRole("heading", { name: "Battery inspected" });
  await expect(badge).toHaveCount(0);

  const first = await as(browser, "admin");
  await first.page.goto("/admin/verifications");
  await first.page.getByLabel("Partner name").fill(partnerName);
  await first.page
    .getByLabel("Ed25519 public key")
    .fill(
      keys.publicKey.export({ type: "spki", format: "der" }).toString("base64"),
    );
  // The screen does not show a partner's ID, which a report must carry.
  const [registered] = await Promise.all([
    first.page.waitForResponse(
      (r) =>
        r.url().endsWith("/inspection-partners") &&
        r.request().method() === "POST",
    ),
    first.page.getByRole("button", { name: "Register partner" }).click(),
  ]);
  const partnerId: string = (await registered.json()).data.id;
  await expect(first.page.getByText(/A second admin must/)).toBeVisible();

  const second = await as(browser, "admin2");
  await second.page.goto("/admin/verifications");
  await second.page
    .getByRole("button", { name: `Activate ${partnerName}` })
    .click();
  await expect(second.page.getByText("Partner activated.")).toBeVisible();

  await first.page.reload();
  await first.page.getByLabel("Listing address ending").fill(slug);
  await first.page.getByRole("button", { name: "Look up listing" }).click();
  const fact = async (term: string) => {
    const value = first.page
      .locator("dt", { hasText: new RegExp(`^${term}$`) })
      .locator("xpath=following-sibling::dd");
    return (await value.innerText()).trim();
  };
  const payload = JSON.stringify({
    v: 1,
    reportId: randomUUID(),
    partnerId,
    publishedAt: await fact("publishedAt"),
    listingId: await fact("listingId"),
    variantId: await fact("variantId"),
    year: Number(await fact("year")),
    method: "DEMO capacity discharge test",
    inspectedOn: new Date(Date.now() - 86_400_000).toISOString().slice(0, 10),
    expiresAt: new Date(Date.now() + 30 * 86_400_000).toISOString(),
  });
  await first.page
    .getByRole("textbox", { name: /^Signed report/ })
    .fill(payload);
  await first.page
    .getByLabel("Report signature (base64)")
    .fill(sign(null, Buffer.from(payload), keys.privateKey).toString("base64"));
  await first.page
    .getByLabel("Where the original is filed")
    .fill("private/DEMO-report");
  await first.page.getByRole("button", { name: "Submit for approval" }).click();
  await expect(first.page.getByText(/Report recorded\./)).toBeVisible();
  const record = first.page
    .getByRole("listitem")
    .filter({ hasText: `Listing ${slug}` });
  await expect(record.getByText(/You cannot approve this/)).toBeVisible();
  await audit(first.page, "verifications pending");

  // The approval is by keyboard alone.
  await second.page.reload();
  const pending = second.page
    .getByRole("listitem")
    .filter({ hasText: `Listing ${slug}` });
  const ok = pending.getByRole("button", { name: "Approve", exact: true });
  await expect(ok).toBeVisible();
  await tabTo(second.page, ok);
  await second.page.keyboard.press("Enter");
  await expect(second.page.getByText(/The badge is now showing/)).toBeVisible();

  await reader.page.reload();
  await expect(badge).toBeVisible();
  await expect(reader.page.getByText(partnerName)).toBeVisible();
  await audit(reader.page, "listing with badge");

  await second.page
    .getByRole("combobox", { name: /^Show/ })
    .selectOption("APPROVED");
  await expect(pending.getByText("Badge is showing.")).toBeVisible();
  await audit(second.page, "verifications approved");
  second.page.on("dialog", (dialog) => void dialog.accept());
  await pending.getByRole("button", { name: "Revoke" }).click();
  await expect(
    second.page.getByText("Revoked.", { exact: true }),
  ).toBeVisible();

  await reader.page.reload();
  await expect(reader.page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(badge).toHaveCount(0);

  await reader.close();
  await first.close();
  await second.close();
});
