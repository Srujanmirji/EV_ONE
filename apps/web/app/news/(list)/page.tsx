import { ArticleCategory } from "@evone/contracts";
import {
  Button,
  buttonClasses,
  cn,
  EmptyState,
  ErrorState,
  TextField,
} from "@evone/ui";
import Link from "next/link";
import { articleDate } from "@/components/articles/article-content";
import {
  articleHref,
  categoryLabels,
  loadArticles,
  newsHref,
} from "@/lib/articles";
import type { SearchParams } from "@/lib/catalogue";
import { sectionFor } from "@/lib/site";
import { sectionMetadata } from "@/lib/site-metadata";

const section = sectionFor("/news");
export const metadata = sectionMetadata(section);
export const dynamic = "force-dynamic";

export default async function NewsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const result = await loadArticles(await searchParams);
  const filters = result.kind === "ok" ? result.filters : {};
  const { q, category: selected, cursor } = filters;
  const featured =
    result.kind === "ok" && !q && !selected && !cursor
      ? result.items[0]?.slug
      : undefined;

  return (
    // Fills the screen like loading.tsx, so a short list never pulls the footer up.
    <main id="main" tabIndex={-1} className="min-h-svh flex-1">
      <section className="bg-graphite text-paper">
        <div className="mx-auto w-full max-w-content px-4 py-14 sm:px-8 sm:py-20">
          <h1 className="max-w-3xl font-display text-4xl font-semibold text-balance sm:text-5xl">
            {section.title}
          </h1>
          <p className="mt-6 max-w-2xl text-lg text-titanium">
            {section.description} {section.availability}
          </p>
        </div>
      </section>

      <div className="mx-auto w-full max-w-content px-4 py-10 sm:px-8 sm:py-14">
        {result.kind === "unavailable" ? (
          <ErrorState
            title="Articles are unavailable right now"
            action={
              <Link href="/news" className={buttonClasses("primary")}>
                Try again
              </Link>
            }
          >
            We could not load articles. Please try again in a moment.
          </ErrorState>
        ) : result.kind === "invalid-filters" ? (
          <ErrorState
            title="This link is not valid"
            action={
              <Link href="/news" className={buttonClasses("primary")}>
                See all articles
              </Link>
            }
          >
            The link may be outdated.
          </ErrorState>
        ) : (
          <>
            <search>
              <form
                // Remounts on navigation, so the box never shows a stale search.
                key={`${q}|${selected}`}
                action="/news"
                method="get"
                className="mb-6 flex max-w-reading flex-wrap items-end gap-3"
              >
                {selected ? (
                  <input type="hidden" name="category" value={selected} />
                ) : null}
                <div className="min-w-0 flex-1">
                  <TextField
                    id="news-search"
                    name="q"
                    type="search"
                    label="Search articles"
                    defaultValue={q ?? ""}
                    minLength={2}
                    maxLength={80}
                  />
                </div>
                <Button type="submit">Search</Button>
              </form>
            </search>
            <nav aria-label="Article type" className="flex flex-wrap gap-2">
              {[undefined, ...ArticleCategory.options].map((category) => (
                <Link
                  key={category ?? "all"}
                  href={newsHref({ q, category })}
                  aria-current={category === selected ? "page" : undefined}
                  className={buttonClasses(
                    category === selected ? "primary" : "secondary",
                  )}
                >
                  {category ? categoryLabels[category] : "All"}
                </Link>
              ))}
            </nav>
            {result.items.length ? (
              <ul className="mt-10 max-w-reading divide-y divide-line border-y border-line">
                {result.items.map((article) => (
                  <li
                    key={article.slug}
                    className={article.slug === featured ? "py-12" : "py-8"}
                  >
                    {article.slug === featured ? (
                      <p className="mb-2 text-sm text-secondary">
                        Latest story
                      </p>
                    ) : null}
                    <p className="text-sm font-semibold">
                      {categoryLabels[article.category]}
                      {article.isDemo ? " · Demo data" : ""}
                    </p>
                    <h2
                      className={cn(
                        "mt-2 font-display font-semibold text-balance break-words",
                        article.slug === featured
                          ? "text-3xl sm:text-4xl"
                          : "text-2xl",
                      )}
                    >
                      <Link
                        href={articleHref(article.slug)}
                        className="inline-flex min-h-11 items-center underline-offset-4 hover:underline"
                      >
                        {article.title}
                      </Link>
                    </h2>
                    <p
                      className={cn(
                        "mt-2 break-words",
                        article.slug === featured && "text-xl",
                      )}
                    >
                      {article.summary}
                    </p>
                    <p className="mt-3 text-sm text-secondary">
                      {article.byline} ·{" "}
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
                      ) : null}
                    </p>
                  </li>
                ))}
              </ul>
            ) : q ? (
              <EmptyState
                className="mt-10"
                title="No articles match your search"
                action={
                  <Link
                    href={newsHref({ category: selected })}
                    className={buttonClasses("secondary")}
                  >
                    Clear search
                  </Link>
                }
              >
                We look in titles and summaries.
              </EmptyState>
            ) : (
              <EmptyState
                className="mt-10"
                title={
                  selected || cursor
                    ? "Nothing here yet"
                    : "No articles have been published yet"
                }
              >
                Articles appear here after editorial review.
              </EmptyState>
            )}
            {result.nextCursor || cursor ? (
              <nav
                aria-label="Pagination"
                className="mt-8 flex flex-wrap gap-3"
              >
                {cursor ? (
                  <Link
                    href={newsHref({ q, category: selected })}
                    className={buttonClasses("secondary")}
                  >
                    Back to newest
                  </Link>
                ) : null}
                {result.nextCursor ? (
                  <Link
                    href={newsHref({
                      q,
                      category: selected,
                      cursor: result.nextCursor,
                    })}
                    className={buttonClasses("primary")}
                  >
                    Older articles
                  </Link>
                ) : null}
              </nav>
            ) : null}
          </>
        )}
      </div>
    </main>
  );
}
