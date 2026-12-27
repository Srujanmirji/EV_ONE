import type { Metadata } from "next";
import { INDEXING_ENABLED, SITE_ORIGIN, type SiteSection } from "./site";

/**
 * The preview must stay out of search indexes and must say plainly that nothing
 * can be bought or paid for yet, until publishing is approved.
 */
export const PREVIEW_DISCLOSURE =
  "This is a preview: no purchases or payments are possible yet.";

const robots = { index: INDEXING_ENABLED, follow: INDEXING_ENABLED };

/** Vehicle pages: the one switch, and demo records never count. */
export function recordRobots(isDemo: boolean) {
  const index = INDEXING_ENABLED && !isDemo;
  return { index, follow: index };
}

/** Root metadata; pages fill the `%s` of the title template. */
export const previewMetadata = {
  metadataBase: new URL(SITE_ORIGIN),
  title: { default: "EVONE — Preview", template: "%s · EVONE" },
  description: `An early look at EVONE, an electric vehicle ecosystem for India. ${PREVIEW_DISCLOSURE}`,
  // No canonical here: it would be inherited, and every page without its own
  // would claim to be the home page.
  robots,
  openGraph: { type: "website", siteName: "EVONE", locale: "en_IN" },
} satisfies Metadata;

export function sectionMetadata(section: SiteSection): Metadata {
  return {
    title: section.title,
    description: section.description,
    robots,
    alternates: { canonical: section.href },
    openGraph: {
      title: `${section.title} · EVONE`,
      description: section.description,
      url: section.href,
    },
  };
}
