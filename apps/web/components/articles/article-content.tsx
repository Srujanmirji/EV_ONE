import type { ArticleCitation } from "@evone/contracts";

export const articleDate = (value: string) =>
  new Intl.DateTimeFormat("en-IN", {
    dateStyle: "long",
    timeZone: "Asia/Kolkata",
  }).format(new Date(value));

/**
 * Body and sources, shared by the public page and the editor preview.
 * Plain text only: React escapes it, and blank lines separate paragraphs.
 */
export function ArticleContent({
  body,
  citations,
}: {
  body: string;
  citations: ArticleCitation[];
}) {
  return (
    <>
      <div className="space-y-5 text-lg break-words">
        {body.split(/\n\s*\n/).map((paragraph, index) => (
          <p key={index} className="whitespace-pre-line">
            {paragraph}
          </p>
        ))}
      </div>
      <section aria-label="Sources" className="mt-12 border-t border-line pt-6">
        <h2 className="font-display text-xl font-semibold">Sources</h2>
        {citations.length ? (
          <ol className="mt-4 list-decimal space-y-4 pl-5">
            {citations.map((source, index) => (
              <li key={index} className="break-words">
                <a
                  href={source.url}
                  rel="noopener noreferrer nofollow"
                  className="inline-flex min-h-11 items-center underline underline-offset-4"
                >
                  {source.title}
                </a>
                <p className="text-sm text-secondary">
                  {source.publisher} · Checked{" "}
                  <time dateTime={source.checkedAt}>
                    {articleDate(source.checkedAt)}
                  </time>
                </p>
              </li>
            ))}
          </ol>
        ) : (
          <p className="mt-4 text-secondary">No sources added yet.</p>
        )}
      </section>
    </>
  );
}
