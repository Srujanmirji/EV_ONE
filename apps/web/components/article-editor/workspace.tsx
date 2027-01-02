"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Button,
  EmptyState,
  ErrorState,
  SelectField,
  Skeleton,
  TextAreaField,
} from "@evone/ui";
import {
  ArticleAdminListResponse,
  ArticleResponse,
  type ArticleView,
} from "@evone/contracts";
import { ArticleContent } from "@/components/articles/article-content";
import { useUnsavedGuard } from "@/lib/use-unsaved-guard";
import { ArticleForm } from "./form";
import { ArticleReviewForm } from "./review-form";
import { UnpublishForm } from "./unpublish-form";

export type ArticleRequest = (
  path: string,
  method?: "GET" | "POST" | "PATCH",
  body?: unknown,
) => Promise<unknown>;
type List = ArticleAdminListResponse["data"];

const filters = [
  ["", "All articles"],
  ["DRAFT", "Draft"],
  ["IN_REVIEW", "Waiting for review"],
  ["REJECTED", "Changes requested"],
  ["PUBLISHED", "Published"],
] as const;
const label = (status: string) => status.replaceAll("_", " ");
const time = (value: string) =>
  `${new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Kolkata",
  }).format(new Date(value))} IST`;

export function ArticleWorkspace({ request }: { request: ArticleRequest }) {
  const [list, setList] = useState<List | null>(null);
  const [article, setArticle] = useState<ArticleView | null>(null);
  const [creating, setCreating] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [pending, setPending] = useState<string | null>("Loading articles…");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [epoch, setEpoch] = useState(0);
  const [filter, setFilter] = useState("");
  // Null until typed, so the saved note shows.
  const [note, setNote] = useState<string | null>(null);
  const [noteMissing, setNoteMissing] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const noticeRef = useRef<HTMLParagraphElement>(null);

  const fetchList = useCallback(
    async (status: string, cursor?: string) => {
      const query = new URLSearchParams({
        ...(status ? { status } : {}),
        ...(cursor ? { cursor } : {}),
      }).toString();
      return ArticleAdminListResponse.parse(
        await request(query ? `?${query}` : ""),
      ).data;
    },
    [request],
  );
  useEffect(() => {
    let active = true;
    fetchList("")
      .then((result) => {
        if (active) setList(result);
      })
      .catch(() => {
        if (active)
          setError(
            "Articles could not load. Check your sign-in, editorial role and API connection, then retry.",
          );
      })
      .finally(() => {
        if (active) setPending(null);
      });
    return () => {
      active = false;
    };
  }, [fetchList]);

  const perform = async (name: string, operation: () => Promise<void>) => {
    setPending(name);
    setError(null);
    setNotice(null);
    try {
      await operation();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "The editorial request failed. Retry when the API is available.",
      );
    } finally {
      setPending(null);
    }
  };
  const savedNote = article?.correctionNote ?? "";
  const unsaved = dirty || (note !== null && note !== savedNote);
  useUnsavedGuard(unsaved);
  const discard = () =>
    !unsaved || window.confirm("Discard unsaved changes and switch articles?");
  const show = (next: ArticleView | null) => {
    // A typed note outlives saves of the same draft correction, nothing else.
    if (next?.id !== article?.id || next?.correction?.status !== "DRAFT")
      setNote(null);
    setNoteMissing(false);
    setArticle(next);
    setCreating(next === null);
    setDirty(false);
    setEpoch((value) => value + 1);
  };
  const open = (id: string) => {
    if (!discard()) return;
    void perform("Opening article…", async () => {
      show(ArticleResponse.parse(await request(`/${id}`)).data);
      // The discard was confirmed, also when reloading the same article.
      setNote(null);
      requestAnimationFrame(() => heading.current?.focus());
    });
  };
  const change = (
    name: string,
    message: string,
    path: string,
    method: "POST" | "PATCH",
    body: unknown,
  ) =>
    void perform(name, async () => {
      show(ArticleResponse.parse(await request(path, method, body)).data);
      setNotice(message);
      await fetchList(filter)
        .then(setList)
        .catch(() =>
          setError(
            "Your change is saved, but the list could not refresh. Retry the list.",
          ),
        );
      requestAnimationFrame(() => noticeRef.current?.focus());
    });

  const busy = !!pending;
  const published = article?.status === "PUBLISHED";
  const correction = article?.correction ?? null;
  // What is being worked on: the pending correction if there is one.
  const current = correction?.document ?? article?.document ?? null;
  const state = published ? (correction?.status ?? null) : article?.status;
  const editable =
    creating ||
    !!(
      article?.isOwner &&
      (published
        ? correction?.status !== "IN_REVIEW"
        : ["DRAFT", "REJECTED"].includes(article.status))
    );

  return (
    <div className="mt-8 grid items-start gap-10 lg:grid-cols-3">
      <section aria-label="Article list" className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-xl font-semibold">Articles</h2>
          <Button
            disabled={busy}
            onClick={() => {
              if (!discard()) return;
              setError(null);
              setNotice(null);
              show(null);
              requestAnimationFrame(() => heading.current?.focus());
            }}
          >
            New article
          </Button>
        </div>
        <SelectField
          label="Status"
          value={filter}
          disabled={busy}
          onChange={(event) => {
            const next = event.target.value;
            setFilter(next);
            setList(null);
            void perform("Loading articles…", async () =>
              setList(await fetchList(next)),
            );
          }}
        >
          {filters.map(([value, text]) => (
            <option key={value} value={value}>
              {text}
            </option>
          ))}
        </SelectField>
        {list ? (
          <>
            <p className="text-sm text-secondary">
              {list.role === "ADMIN" ? "All articles" : "Your articles"}
            </p>
            {list.items.length ? (
              <ul className="divide-y divide-line border-y border-line">
                {list.items.map((item) => (
                  <li key={item.id}>
                    <Button
                      variant="ghost"
                      disabled={busy}
                      onClick={() => open(item.id)}
                      className="w-full flex-wrap justify-start rounded-none px-2 py-4 text-left whitespace-normal"
                    >
                      <span className="w-full font-semibold">{item.title}</span>
                      <span className="text-sm font-normal text-secondary">
                        {label(item.status)}
                        {item.correctionStatus
                          ? ` · Correction ${label(item.correctionStatus)}`
                          : ""}{" "}
                        · Revision {item.version}
                      </span>
                    </Button>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState
                title={
                  filter ? "No articles with this status" : "No articles yet"
                }
              >
                {filter
                  ? "Choose another status to see other articles."
                  : "A new article stays private until admin approval."}
              </EmptyState>
            )}
          </>
        ) : busy ? (
          <Skeleton label="Loading articles" />
        ) : null}
        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            disabled={busy}
            onClick={() =>
              void perform("Refreshing…", async () =>
                setList(await fetchList(filter)),
              )
            }
          >
            Refresh list
          </Button>
          {list?.nextCursor ? (
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() =>
                void perform("Loading more…", async () =>
                  setList(await fetchList(filter, list.nextCursor!)),
                )
              }
            >
              Next page
            </Button>
          ) : null}
        </div>
      </section>

      <section
        aria-label="Article editor"
        className="min-w-0 space-y-6 lg:col-span-2"
      >
        <h2
          ref={heading}
          tabIndex={-1}
          className="scroll-mt-24 font-display text-2xl font-semibold break-words"
        >
          {creating
            ? "New article"
            : (article?.document.title ?? "Choose an article")}
        </h2>
        {pending ? (
          <p role="status" className="text-secondary">
            {pending}
          </p>
        ) : null}
        {error ? (
          <ErrorState title="Editorial action unavailable">
            <span>{error}</span>
            {article ? (
              <Button
                variant="secondary"
                disabled={busy}
                onClick={() => open(article.id)}
                className="mt-4"
              >
                Reload saved revision
              </Button>
            ) : null}
          </ErrorState>
        ) : null}
        {notice ? (
          <p
            ref={noticeRef}
            tabIndex={-1}
            role="status"
            className="scroll-mt-24 rounded-card bg-mist p-4"
          >
            {notice}
          </p>
        ) : null}
        {article ? (
          <div className="border-y border-line py-4 text-sm">
            <p className="font-semibold">
              {label(article.status)} · Revision {article.version}
            </p>
            <p className="mt-2 text-secondary">
              Last changed{" "}
              <time dateTime={article.updatedAt}>
                {time(article.updatedAt)}
              </time>
            </p>
            {article.reviewReason || correction?.reason ? (
              <p className="mt-2 break-words">
                Changes requested: {article.reviewReason ?? correction?.reason}
              </p>
            ) : null}
            {article.correctedAt ? (
              <p className="mt-2 text-secondary">
                Last corrected{" "}
                <time dateTime={article.correctedAt}>
                  {time(article.correctedAt)}
                </time>
              </p>
            ) : null}
            {published ? (
              <p className="mt-2">
                {correction
                  ? `This article is live. Correction ${label(correction.status)}: readers still see the published text until a different admin approves it.`
                  : "This article is live. A saved change is a correction, shown to readers only after a different admin approves it."}
              </p>
            ) : null}
          </div>
        ) : null}

        {editable ? (
          <ArticleForm
            key={epoch}
            initial={current}
            saveLabel={published ? "Save correction" : "Save draft"}
            busy={busy}
            onDirty={() => setDirty(true)}
            onSave={(document) =>
              change(
                published ? "Saving correction…" : "Saving draft…",
                `${published ? "Correction" : "Draft"} saved. The public site is unchanged.`,
                article ? `/${article.id}` : "",
                article ? "PATCH" : "POST",
                article ? { version: article.version, document } : { document },
              )
            }
          />
        ) : current ? (
          <section aria-label="Preview">
            {published && article?.correctionNote ? (
              <p className="mb-4 break-words rounded-card bg-mist p-4">
                Correction note: {article.correctionNote}
              </p>
            ) : null}
            <p className="text-sm text-secondary">
              {current.category} · {current.byline}
            </p>
            <h3 className="mt-2 font-display text-xl font-semibold break-words">
              {current.title}
            </h3>
            <p className="my-4 break-words text-secondary">{current.summary}</p>
            <ArticleContent body={current.body} citations={current.citations} />
          </section>
        ) : null}

        {article?.isOwner && state === "DRAFT" ? (
          <div className="space-y-2">
            {published ? (
              <TextAreaField
                id="correction-note"
                label="Correction note"
                hint="Say what changed. Readers see this after approval."
                required
                rows={3}
                maxLength={500}
                value={note ?? savedNote}
                disabled={busy}
                error={
                  noteMissing
                    ? "Say what changed before submitting."
                    : undefined
                }
                onChange={(event) => {
                  setNote(event.target.value);
                  setNoteMissing(false);
                }}
              />
            ) : null}
            <Button
              disabled={busy || dirty || current!.citations.length === 0}
              onClick={() => {
                const correctionNote = (note ?? savedNote).trim();
                if (published && !correctionNote) {
                  setNoteMissing(true);
                  document.getElementById("correction-note")?.focus();
                  return;
                }
                change(
                  "Submitting…",
                  "Submitted for a different admin to review.",
                  `/${article.id}/submit`,
                  "POST",
                  {
                    version: article.version,
                    ...(published ? { correctionNote } : {}),
                  },
                );
              }}
            >
              Submit for review
            </Button>
            {dirty || current!.citations.length === 0 ? (
              <p className="text-sm text-secondary">
                Save the draft with at least one source before submitting.
              </p>
            ) : null}
          </div>
        ) : null}
        {article?.canReview ? (
          <ArticleReviewForm
            key={`${article.id}:${article.version}`}
            version={article.version}
            busy={busy}
            onReview={(input) =>
              change(
                "Recording review…",
                "Review recorded.",
                `/${article.id}/review`,
                "POST",
                input,
              )
            }
          />
        ) : null}
        {article &&
        correction &&
        (article.isOwner || list?.role === "ADMIN") ? (
          <Button
            variant="secondary"
            disabled={busy}
            onClick={() => {
              if (
                window.confirm(
                  "Discard this correction? The published article stays as it is.",
                )
              )
                change(
                  "Discarding…",
                  "Correction discarded. Its text stays in the revisions.",
                  `/${article.id}/discard-correction`,
                  "POST",
                  { version: article.version },
                );
            }}
          >
            Discard correction
          </Button>
        ) : null}
        {article && published ? (
          <UnpublishForm
            key={`${article.id}:${article.version}`}
            version={article.version}
            busy={busy}
            onUnpublish={(input) =>
              change(
                "Unpublishing…",
                "Unpublished. The article is a private draft again.",
                `/${article.id}/unpublish`,
                "POST",
                input,
              )
            }
          />
        ) : null}

        {article ? (
          <section aria-label="Revision history">
            <h3 className="font-display text-xl font-semibold">
              Recent revisions
            </h3>
            <ul className="mt-4 divide-y divide-line border-y border-line">
              {article.revisions.map((revision) => (
                <li key={revision.version} className="py-2">
                  <details>
                    <summary className="flex min-h-11 cursor-pointer items-center text-sm">
                      Revision {revision.version} ·{" "}
                      {revision.isCorrection ? "Correction " : ""}
                      {revision.action} · {time(revision.createdAt)}
                    </summary>
                    <div className="space-y-4 py-4">
                      <p className="text-sm break-all text-secondary">
                        Account: {revision.editorId}
                      </p>
                      {revision.reason ? (
                        <p className="break-words">
                          {revision.isCorrection && revision.action !== "REJECT"
                            ? "Correction note"
                            : "Reason"}
                          : {revision.reason}
                        </p>
                      ) : null}
                      <p className="font-semibold break-words">
                        {revision.document.title}
                      </p>
                      <ArticleContent
                        body={revision.document.body}
                        citations={revision.document.citations}
                      />
                    </div>
                  </details>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </section>
    </div>
  );
}
