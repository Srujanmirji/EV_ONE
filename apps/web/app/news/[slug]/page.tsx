import { buttonClasses, ErrorState } from "@evone/ui";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import {
  ArticleContent,
  articleDate,
} from "@/components/articles/article-content";
import { ShareButton } from "@/components/articles/share-button";
import {
  articleHref,
  categoryLabels,
  loadArticle,
  readingMinutes,
} from "@/lib/articles";
import { sectionFor, SITE_ORIGIN } from "@/lib/site";
import { recordRobots, sectionMetadata } from "@/lib/site-metadata";

export const dynamic = "force-dynamic";

/** One read per request, shared by metadata and the page. */
const readArticle = cache((slug: string) => loadArticle(slug));

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const result = await readArticle(slug);
  const section = sectionFor("/news");
  if (result.kind !== "ok")
    return {
      ...sectionMetadata(section),
      // Whether it is a demo record is unknown, so it stays out of the index.
      robots: recordRobots(true),
      alternates: { canonical: articleHref(slug) },
    };
  const { title, summary, byline, publishedAt, correctedAt, isDemo } =
    result.article;
  const base = sectionMetadata({
    ...section,
    title,
    description: summary.slice(0, 160),
  });
  return {
    ...base,
    robots: recordRobots(isDemo),
    authors: [{ name: byline }],
    alternates: { canonical: articleHref(slug) },
    openGraph: {
      ...base.openGraph,
      url: articleHref(slug),
      type: "article",
      publishedTime: publishedAt,
      ...(correctedAt ? { modifiedTime: correctedAt } : {}),
      authors: [byline],
    },
  };
}

export default async function ArticlePage({ params }: Props) {
  const { slug } = await params;
  const result = await readArticle(slug);
  if (result.kind === "not-found") notFound();
  if (result.kind === "unavailable")
    return (
      <main
        id="main"
        tabIndex={-1}
        className="mx-auto w-full max-w-content flex-1 px-4 py-14 sm:px-8"
      >
        <h1 className="sr-only">Article</h1>
        <ErrorState
          title="This article is unavailable right now"
          action={
            <Link href={articleHref(slug)} className={buttonClasses("primary")}>
              Try again
            </Link>
          }
        >
          We could not load this article. Please try again in a moment.
        </ErrorState>
      </main>
    );

  const { article } = result;
  const structuredData = {
    "@context": "https://schema.org",
    "@type": article.category === "NEWS" ? "NewsArticle" : "Article",
    headline: article.title,
    description: article.summary,
    datePublished: article.publishedAt,
    ...(article.correctedAt ? { dateModified: article.correctedAt } : {}),
    author: { "@type": "Person", name: article.byline },
    mainEntityOfPage: `${SITE_ORIGIN}${articleHref(slug)}`,
  };
  return (
    <main
      id="main"
      tabIndex={-1}
      className="mx-auto w-full max-w-content flex-1 px-4 py-8 sm:px-8 sm:py-12"
    >
      {!article.isDemo ? (
        <script
          type="application/ld+json"
          // "<" is escaped so editor text cannot close the script element.
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(structuredData).replace(/</g, "\\u003c"),
          }}
        />
      ) : null}
      <article className="mx-auto max-w-reading">
        <Link
          href="/news"
          className="inline-flex min-h-11 items-center text-secondary underline underline-offset-4"
        >
          All articles
        </Link>
        <p className="mt-6 text-sm font-semibold">
          {categoryLabels[article.category]}
          {article.isDemo ? " · Demo data" : ""}
        </p>
        <h1 className="mt-3 font-display text-3xl font-semibold text-balance break-words sm:text-5xl">
          {article.title}
        </h1>
        <p className="mt-5 text-xl break-words text-secondary">
          {article.summary}
        </p>
        <p className="mt-5 text-sm text-secondary">
          {article.byline} · Published{" "}
          <time dateTime={article.publishedAt}>
            {articleDate(article.publishedAt)}
          </time>
          {article.correctedAt ? (
            <>
              {" "}
              · Corrected{" "}
              <time dateTime={article.correctedAt}>
                {articleDate(article.correctedAt)}
              </time>
            </>
          ) : null}{" "}
          · {readingMinutes(article.body)} min read
        </p>
        <div className="mt-4 mb-10 border-b border-line pb-6">
          <ShareButton title={article.title} />
        </div>
        {article.correctionNote ? (
          <section
            aria-label="Correction"
            className="mb-10 border-l-2 border-line pl-4"
          >
            <h2 className="text-sm font-semibold">What we corrected</h2>
            <p className="mt-1 break-words whitespace-pre-line">
              {article.correctionNote}
            </p>
          </section>
        ) : null}
        <ArticleContent body={article.body} citations={article.citations} />
      </article>
    </main>
  );
}
