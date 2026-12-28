import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import {
  expect,
  type Browser,
  type Locator,
  type Page,
} from "@playwright/test";
import { RUN_FILE, stateFile } from "./env";

export const PEOPLE = [
  "seller",
  "buyer",
  "moderator",
  "admin",
  "dealer",
  "editor",
  "admin2",
] as const;
export type Person = (typeof PEOPLE)[number];

/** Separates this run's fictional records from earlier ones. */
export const run = () => readFileSync(RUN_FILE, "utf8");
export const emailOf = (person: Person) => `${person}-${run()}@example.test`;

export async function as(browser: Browser, person: Person) {
  const context = await browser.newContext({
    storageState: stateFile(person),
  });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  return {
    page,
    close: async () => {
      expect(errors, `${person} page errors`).toEqual([]);
      await context.close();
    },
  };
}

/** A generated picture, so no real photograph is committed. */
export async function picture(page: Page) {
  const scratch = await page.context().newPage();
  await scratch.setViewportSize({ width: 800, height: 600 });
  await scratch.setContent(
    '<body style="margin:0;height:600px;background:#345;color:#fff;font:64px sans-serif">DEMO photo</body>',
  );
  const buffer = await scratch.screenshot();
  await scratch.close();
  return { name: "demo.png", mimeType: "image/png", buffer };
}

/**
 * The accessibility floor at phone and desktop width: no axe violations, no
 * sideways scroll, and 44px targets for the controls inside <main>.
 */
export async function audit(page: Page, label: string) {
  // Next.js can add a dynamic page's <title> after its content has rendered.
  await expect(page).toHaveTitle(/\S/);
  const original = page.viewportSize()!;
  for (const width of [375, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    // Let colour transitions finish, or axe reads a half-way shade.
    await page.evaluate(() =>
      Promise.all(
        document
          .getAnimations()
          .filter((a) => a.effect?.getTiming().iterations !== Infinity)
          .map((a) => a.finished.catch(() => undefined)),
      ),
    );
    const { violations } = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
      .analyze();
    expect
      .soft(
        violations.map(
          (v) =>
            `${v.id}: ${v.nodes.map((n) => `${n.target} ${n.any[0]?.message ?? ""}`).join(", ")}`,
        ),
        `${label} axe at ${width}px`,
      )
      .toEqual([]);
    const problems = await page.evaluate(() => {
      const found: string[] = [];
      const extra =
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth;
      if (extra > 0) {
        // Name what sticks out, so a CI log is enough to fix it. Text can
        // overflow a box that itself fits, so text and scroll widths count too.
        const edge = document.documentElement.clientWidth;
        const name = (e: Element) =>
          `${e.tagName}.${e.getAttribute("class")} "${(e.textContent || "").trim().slice(0, 50)}"`;
        const all = [...document.querySelectorAll("body, body *")];
        const past = (e: Element) => e.getBoundingClientRect().right > edge + 1;
        const boxes = all
          .filter((e) => past(e) && ![...e.children].some(past))
          .map((e) => `box ${name(e)}`);
        const texts = all.flatMap((e) =>
          [...e.childNodes]
            .filter((node) => node.nodeType === Node.TEXT_NODE)
            .filter((node) => {
              const range = document.createRange();
              range.selectNodeContents(node);
              return range.getBoundingClientRect().right > edge + 1;
            })
            .map(() => `text in ${name(e)}`),
        );
        const spills = (e: Element) =>
          e.clientWidth > 0 &&
          e.scrollWidth > e.clientWidth + 1 &&
          getComputedStyle(e).overflowX === "visible";
        const inner = all
          .filter((e) => spills(e) && ![...e.children].some(spills))
          .map((e) => `spills ${e.scrollWidth}/${e.clientWidth} ${name(e)}`);
        const culprits = [...boxes, ...texts, ...inner].slice(0, 6);
        found.push(`scrolls sideways by ${extra}px: ${culprits.join(" | ")}`);
      }
      for (const element of document.querySelectorAll<HTMLElement>(
        "main :is(button, input, select, textarea, summary, a[href])",
      )) {
        // A checkbox is also hit through its label; a link in a sentence is
        // exempt.
        const label =
          element.matches("[type=checkbox], [type=radio]") &&
          (element as HTMLInputElement).labels?.[0];
        const target = label || element;
        if (getComputedStyle(element).display === "inline") continue;
        const box = target.getBoundingClientRect();
        if (box.width <= 1 || box.height <= 1) continue;
        if (box.height < 43.5 || box.width < 24)
          found.push(
            `${element.tagName} "${(element.textContent || element.getAttribute("aria-label") || element.getAttribute("type") || "").trim().slice(0, 40)}" is ${Math.round(box.width)}x${Math.round(box.height)}`,
          );
      }
      return found;
    });
    expect.soft(problems, `${label} layout at ${width}px`).toEqual([]);
  }
  await page.setViewportSize(original);
}

/** Keyboard only: Tab to the control, checking every stop shows its focus. */
export async function tabTo(page: Page, target: Locator) {
  for (let i = 0; i < 60; i++) {
    await page.keyboard.press("Tab");
    // The focused control (or the wrapper that draws its ring) must look
    // different from how it looks without focus; a resting shadow is not one.
    const visible = await page.evaluate(() => {
      const element = document.activeElement as HTMLElement | null;
      if (!element || element === document.body) return true;
      const look = () =>
        [element, element.parentElement!]
          .map((node) => {
            const s = getComputedStyle(node);
            return `${s.outlineStyle} ${s.outlineWidth} ${s.outlineColor} ${s.boxShadow} ${s.borderColor}`;
          })
          .join("|");
      // Transitions would report the old shade for a few frames.
      const still = document.createElement("style");
      still.textContent = "* { transition: none !important }";
      document.head.append(still);
      const focused = look();
      element.blur();
      const resting = look();
      element.focus();
      still.remove();
      return focused !== resting;
    });
    const at = await page.evaluate(() =>
      document.activeElement?.outerHTML.slice(0, 120),
    );
    expect.soft(visible, `no focus indicator on ${at}`).toBe(true);
    if (await target.evaluate((node) => node === document.activeElement))
      return;
  }
  throw new Error("Not reachable with Tab");
}
