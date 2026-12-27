import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import ArticlePage from "../app/news/[slug]/page";

const article = (slug: string, isDemo: boolean, correctedAt?: string) =>
  Response.json({
    data: {
      slug,
      title: "Charging </script> at home",
      summary: "A summary.",
      category: "GUIDE",
      byline: "A Writer",
      isDemo,
      publishedAt: "2026-12-01T00:00:00.000Z",
      correctedAt,
      body: "Body.",
      citations: [],
    },
  });

const render = async (slug: string, isDemo: boolean, correctedAt?: string) => {
  vi.stubEnv("API_BASE_URL", "http://127.0.0.1:4100");
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(article(slug, isDemo, correctedAt)),
  );
  return renderToStaticMarkup(
    await ArticlePage({ params: Promise.resolve({ slug }) }),
  );
};

describe("article structured data", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("describes a published article and keeps editor text inside the script", async () => {
    const html = await render("real-article", false);
    const json = /<script type="application\/ld\+json">(.*?)<\/script>/.exec(
      html,
    )?.[1];
    expect(json).not.toContain("</");
    expect(JSON.parse(json!)).toMatchObject({
      "@type": "Article",
      headline: "Charging </script> at home",
      datePublished: "2026-12-01T00:00:00.000Z",
    });
  });

  it("dates a correction, and only a correction", async () => {
    expect(await render("plain-article", false)).not.toContain("dateModified");
    expect(
      await render("fixed-article", false, "2026-12-05T00:00:00.000Z"),
    ).toContain('"dateModified":"2026-12-05T00:00:00.000Z"');
  });

  it("says nothing about demo articles", async () => {
    expect(await render("demo-article", true)).not.toContain("ld+json");
  });
});
