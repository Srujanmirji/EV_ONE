import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test as setup } from "@playwright/test";
import { INBOX, RUN_FILE, stateFile } from "./env";
import { emailOf, PEOPLE, type Person } from "./people";

setup.describe.configure({ mode: "serial" });

setup.beforeAll(() => writeFileSync(RUN_FILE, Date.now().toString(36)));

for (const person of PEOPLE)
  setup(`${person} signs in with an emailed code`, async ({ page }) => {
    const email = emailOf(person);
    const code = join(
      INBOX,
      `${createHash("sha256").update(email).digest("hex")}.txt`,
    );
    rmSync(code, { force: true });
    await page.goto("/login");
    await page.getByLabel("Test email").fill(email);
    // Three code emails a minute are allowed per address of origin. Wait the
    // limit out rather than loosening it.
    for (let attempt = 0; ; attempt++) {
      const [sent] = await Promise.all([
        page.waitForResponse("**/auth/email/send"),
        page.getByRole("button", { name: "Send code" }).click(),
      ]);
      if (sent.ok()) break;
      expect(sent.status(), "code request").toBe(429);
      expect(attempt, "rate limit attempts").toBeLessThan(2);
      const wait = Number(sent.headers()["retry-after"] ?? 60);
      await page.waitForTimeout((wait + 1) * 1000);
      await page.reload();
      await page.getByLabel("Test email").fill(email);
    }
    await expect.poll(() => existsSync(code)).toBe(true);
    await page
      .locator("#evone-local-code")
      .fill(readFileSync(code, "utf8").trim());
    await page.locator('form button[type="submit"]').click();
    await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
    await page.context().storageState({ path: stateFile(person) });
  });

/** Staff roles come from the operator command, as they would for real. */
const staff: [Person, string][] = [
  ["editor", "EDITOR"],
  ["moderator", "MODERATOR"],
  ["admin", "ADMIN"],
  ["admin2", "ADMIN"],
];
setup("an operator grants the staff roles", () => {
  for (const [person, role] of staff)
    execFileSync(
      "node",
      ["../api/dist/identity/grant-role-cli.js", emailOf(person), role],
      { stdio: "pipe" },
    );
});
