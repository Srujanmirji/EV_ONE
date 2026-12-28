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

describe("privacy page matches the code", () => {
  const html = renderToStaticMarkup(<privacy.default />);

  it.each([
    "directly from your browser to our storage provider, which sees your IP address",
    "invitation code",
    "Older enquiries may hold a phone number",
    "sees your message and email address, and the phone number if an older enquiry holds one",
    "removes your email address and any phone number from the seller",
    "Listing reports",
    "seller declaration",
    "Ordering accessories",
    "Loan and insurance requests",
    "Charger reports",
    "Emails we send",
    "an approved, refused or taken-down listing",
    "cleanup job is running, it removes expired sign-in records every hour",
    "marks a deletion request complete, the contact details on your loan and insurance requests are erased",
    "While ordering and finance requests are switched off",
    "unpaid order quotes, 24 hours after they expire",
    "If ordering is switched on, EVONE administrators see the delivery details of an order",
  ])("discloses: %s", (text) => {
    expect(html).toContain(text);
  });

  it("drops the statements that stopped being true", () => {
    expect(html).not.toContain("Nothing is deleted automatically");
    expect(html).not.toContain("does not collect loan or insurance");
  });
});

describe("terms page with deferred features on or off", () => {
  const html = renderToStaticMarkup(<terms.default />);

  it("limits the no-payments statement to vehicles", () => {
    expect(html).toContain("does not take payments or deposits for vehicles");
    expect(html).toContain("Accessory ordering may not be switched on");
    expect(html).toContain("demonstration data");
    expect(html).not.toContain("cannot be ordered yet");
  });
});

describe("support page sign-in help", () => {
  it("states the three-try code limit", () => {
    expect(renderToStaticMarkup(<support.default />)).toContain("three tries");
  });
});
