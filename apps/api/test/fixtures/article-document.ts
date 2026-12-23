import type { ArticleDocument } from "@evone/contracts";

/** Obviously fictional. Real articles come from an editor, never from code. */
export function articleDocument(suffix: string): ArticleDocument {
  return {
    slug: `demo-fictional-article-${suffix.toLowerCase()}`,
    title: "DEMO fictional article about an imaginary scooter",
    summary: "DEMO synthetic summary. Nothing here is real.",
    category: "GUIDE",
    byline: "DEMO Editor",
    body: "DEMO first paragraph.\n\nDEMO second paragraph with <b>no markup</b>.",
    citations: [
      {
        title: "DEMO source",
        publisher: "DEMO Publisher",
        url: "https://example.com/demo-source",
        checkedAt: "2026-12-01",
      },
    ],
  };
}
