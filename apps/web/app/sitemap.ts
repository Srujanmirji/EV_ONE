import type { MetadataRoute } from "next";
import { accessoryHref, loadAccessories } from "@/lib/accessories";
import { articleHref, loadArticles } from "@/lib/articles";
import { SITE_ORIGIN, sections } from "@/lib/site";

// Articles and products are published after the build, so read them per request.
export const dynamic = "force-dynamic";

// ponytail: stops after 50 API pages; split with generateSitemaps() past that.
const MAX_PAGES = 50;

/** If the API is down, the static sections are still listed. */
async function articleEntries(): Promise<MetadataRoute.Sitemap> {
  const entries: MetadataRoute.Sitemap = [];
  let cursor: string | undefined;
  for (let page = 0; page < MAX_PAGES; page++) {
    const result = await loadArticles({ cursor });
    if (result.kind !== "ok") break;
    for (const { slug, publishedAt, correctedAt } of result.items)
      entries.push({
        url: `${SITE_ORIGIN}${articleHref(slug)}`,
        lastModified: correctedAt ?? publishedAt,
      });
    if (!result.nextCursor) break;
    cursor = result.nextCursor;
  }
  return entries;
}

/** Demo products stay out, like their structured data would. */
async function productEntries(): Promise<MetadataRoute.Sitemap> {
  const entries: MetadataRoute.Sitemap = [];
  let cursor: string | undefined;
  for (let page = 0; page < MAX_PAGES; page++) {
    const result = await loadAccessories({ cursor });
    if (result.kind !== "ok") break;
    for (const { slug, isDemo } of result.products)
      if (!isDemo)
        entries.push({ url: `${SITE_ORIGIN}${accessoryHref(slug)}` });
    if (!result.nextCursor) break;
    cursor = result.nextCursor;
  }
  return entries;
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  return [
    { url: `${SITE_ORIGIN}/` },
    ...sections.map((s) => ({ url: `${SITE_ORIGIN}${s.href}` })),
    ...(await articleEntries()),
    ...(await productEntries()),
  ];
}
