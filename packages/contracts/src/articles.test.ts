import { describe, expect, it } from "vitest";
import { ArticleDocument, ArticleReview } from "./articles.js";

const document = {
  slug: "demo-fictional-article",
  title: "DEMO fictional article",
  summary: "DEMO synthetic summary.",
  category: "NEWS",
  byline: "DEMO Editor",
  body: "DEMO synthetic body. <b>not markup</b>",
  citations: [
    {
      title: "DEMO source",
      publisher: "DEMO Publisher",
      url: "https://example.com/demo",
      checkedAt: "2026-12-01",
    },
  ],
};

describe("article contracts", () => {
  it("keeps body text exactly as typed", () => {
    expect(ArticleDocument.parse(document).body).toBe(document.body);
  });
  it.each([
    "http://example.com/demo",
    "javascript:alert(1)",
    "https://user:pass@example.com/demo",
  ])("rejects unsafe citation URL %s", (url) => {
    const citations = [{ ...document.citations[0], url }];
    expect(ArticleDocument.safeParse({ ...document, citations }).success).toBe(
      false,
    );
  });
  it("needs reviewed sources to approve and a reason to reject", () => {
    const base = { version: 1, reviewedSources: false };
    expect(
      ArticleReview.safeParse({ ...base, decision: "APPROVE" }).success,
    ).toBe(false);
    expect(
      ArticleReview.safeParse({ ...base, decision: "REJECT" }).success,
    ).toBe(false);
  });
});
