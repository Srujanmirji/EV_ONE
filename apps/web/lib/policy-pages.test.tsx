import { existsSync } from "node:fs";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import * as privacy from "../app/privacy/page";
import sitemap from "../app/sitemap";
import * as support from "../app/support/page";
import * as terms from "../app/terms/page";
import { SiteFooter } from "../components/site-footer";
import { policyLinks } from "./site";

const pages = { "/terms": terms, "/privacy": privacy, "/support": support };

describe("draft policy pages (EV-076)", () => {
  it.each(Object.entries(pages))(
    "%s is marked as a draft, noindex, with visible placeholders",
    (href, page) => {
      const html = renderToStaticMarkup(<page.default />);
      expect(html).toContain("Draft, awaiting legal review");
      expect(html).toContain("[To be confirmed:");
      // No contact detail may be invented.
      expect(html).not.toMatch(/mailto:|tel:|[\w.]+@[\w.]+|\+91/);
      expect(page.metadata.robots).toEqual({ index: false, follow: false });
      expect(
        existsSync(new URL(`../app${href}/page.tsx`, import.meta.url)),
      ).toBe(true);
    },
  );

  it("is linked from the footer and absent from the sitemap", async () => {
    // No API in this test: the sitemap logs that it skipped articles.
    vi.spyOn(console, "error").mockImplementation(() => {});
    const footer = renderToStaticMarkup(<SiteFooter />);
    const urls = (await sitemap()).map((entry) => new URL(entry.url).pathname);
    expect(policyLinks.map((link) => link.href)).toEqual(Object.keys(pages));
    for (const href of Object.keys(pages)) {
      expect(footer).toContain(`href="${href}"`);
      expect(urls).not.toContain(href);
    }
  });
});

describe("support page and listing reports", () => {
  const render = () => renderToStaticMarkup(<support.default />);

  it("describes the report button only while the feature is on", () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("LOCAL_EMAIL_AUTH_ENABLED", "true");
    vi.stubEnv("LISTING_REVIEW_ENABLED", "true");
    expect(render()).toContain("Report this listing");
    expect(render()).not.toContain("no report button");
    vi.stubEnv("LISTING_REVIEW_ENABLED", "false");
    expect(render()).toContain("no report button");
    expect(render()).not.toContain("Report this listing");
    vi.unstubAllEnvs();
  });
});
