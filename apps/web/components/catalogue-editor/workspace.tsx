"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Button,
  buttonClasses,
  EmptyState,
  ErrorState,
  SelectField,
  Skeleton,
} from "@evone/ui";
import Link from "next/link";
import {
  CatalogueDraftListResponse,
  CatalogueDraftResponse,
  CatalogueDraftStatus,
  missingCatalogueSources,
} from "@evone/contracts";
import type {
  CatalogueDocument,
  CatalogueDraftCreate,
  CatalogueDraftView,
} from "@evone/contracts";
import { ChangeForm } from "./change-form";
import { ChangeSummary } from "./change-summary";
import { CatalogueReviewForm } from "./review-form";
import { DraftForm } from "./draft-form";
import { RequestError } from "@/components/leads/request";
import { loginHref } from "@/lib/auth/destination";
import { documentChanges } from "@/lib/catalogue-editor/form";

// Every conflict shares one error code, so the API's wording tells them apart.
const VERSION_CONFLICT = "This draft changed. Reload before continuing.";

const kindLabels = {
  NEW: "New vehicle",
  CORRECTION: "Correction",
  ARCHIVE_VARIANT: "Archive request",
};
/** An archive request publishes nothing, so its end states read differently. */
function statusLabel({
  kind,
  status,
}: Pick<CatalogueDraftView, "kind" | "status">) {
  if (kind === "ARCHIVE_VARIANT" && status === "PUBLISHED") return "APPROVED";
  return status.replaceAll("_", " ");
}

export type EditorRequest = (
  path: string,
  method?: "GET" | "POST" | "PATCH",
  body?: unknown,
) => Promise<unknown>;
type List = ReturnType<typeof CatalogueDraftListResponse.parse>["data"];
export function CatalogueWorkspace({ request }: { request: EditorRequest }) {
  const [list, setList] = useState<List | null>(null),
    [draft, setDraft] = useState<CatalogueDraftView | null>(null);
  const [creating, setCreating] = useState(false),
    [dirty, setDirty] = useState(false),
    [pending, setPending] = useState<string | null>("Loading drafts…"),
    [error, setError] = useState<string | null>(null),
    [notice, setNotice] = useState<string | null>(null);
  const [filter, setFilter] = useState("");
  const [failure, setFailure] = useState<"signed-out" | "conflict" | null>(
    null,
  );
  const [formEpoch, setFormEpoch] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const noticeRef = useRef<HTMLParagraphElement>(null);
  const fetchList = useCallback(
    async (status: string, cursor?: string) => {
      const query = new URLSearchParams({
        ...(status ? { status } : {}),
        ...(cursor ? { cursor } : {}),
      }).toString();
      return CatalogueDraftListResponse.parse(
        await request(`/drafts${query ? `?${query}` : ""}`),
      ).data;
    },
    [request],
  );
  // The role arrives with the first list; an admin then starts on the queue.
  const fetchFirst = useCallback(async () => {
    const all = await fetchList("");
    const status = all.role === "ADMIN" ? "IN_REVIEW" : "";
    return { status, data: status ? await fetchList(status) : all };
  }, [fetchList]);
  const loadList = async (cursor?: string, status = filter) => {
    setList(await fetchList(status, cursor));
    setFilter(status);
  };
  const fail = useCallback((cause: unknown) => {
    const status = cause instanceof RequestError ? cause.status : null;
    setFailure(
      status === 401
        ? "signed-out"
        : status === 409 && (cause as Error).message === VERSION_CONFLICT
          ? "conflict"
          : null,
    );
  }, []);
  useEffect(() => {
    if (!dirty) return;
    const guard = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    // In-app links do not fire beforeunload. Capture phase, to run before them.
    // shortcut: browser Back and Forward are not asked about; the App Router
    // has no hook to cancel them.
    const follow = (event: MouseEvent) => {
      const link = (event.target as Element).closest("a[href]");
      if (
        !link ||
        link.getAttribute("target") === "_blank" ||
        link.getAttribute("href")!.startsWith("#") ||
        link.hasAttribute("download") ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        window.confirm("Leave without saving your changes?")
      )
        return;
      event.preventDefault();
      event.stopPropagation();
    };
    window.addEventListener("beforeunload", guard);
    document.addEventListener("click", follow, true);
    return () => {
      window.removeEventListener("beforeunload", guard);
      document.removeEventListener("click", follow, true);
    };
  }, [dirty]);
  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const { data, status } = await fetchFirst();
        if (active) {
          setList(data);
          setFilter(status);
        }
      } catch (cause) {
        if (active) {
          fail(cause);
          setError(
            "Drafts could not load. Check your sign-in, catalogue role and API connection, then retry.",
          );
        }
      } finally {
        if (active) setPending(null);
      }
    })();
    return () => {
      active = false;
    };
  }, [fetchFirst, fail]);
  const perform = async (label: string, operation: () => Promise<void>) => {
    setPending(label);
    setError(null);
    setNotice(null);
    setFailure(null);
    try {
      await operation();
    } catch (cause) {
      fail(cause);
      setError(
        cause instanceof Error
          ? cause.message
          : "The catalogue request failed. Retry when the API is available.",
      );
    } finally {
      setPending(null);
    }
  };
  const discard = () =>
    !dirty || window.confirm("Discard unsaved changes and switch drafts?");
  const open = (id: string) => {
    if (!discard()) return;
    void perform("Opening draft…", async () => {
      setDraft(
        CatalogueDraftResponse.parse(await request(`/drafts/${id}`)).data,
      );
      setCreating(false);
      setDirty(false);
      setFormEpoch((value) => value + 1);
      requestAnimationFrame(() => heading.current?.focus());
    });
  };
  const save = async (document: CatalogueDocument) =>
    perform("Saving draft…", async () => {
      const data = CatalogueDraftResponse.parse(
        await request(
          draft ? `/drafts/${draft.id}` : "/drafts",
          draft ? "PATCH" : "POST",
          draft ? { version: draft.version, document } : { document },
        ),
      ).data;
      setDraft(data);
      setCreating(false);
      setDirty(false);
      setNotice("Draft saved. Public catalogue data is unchanged.");
      await loadList().catch(() =>
        setError(
          "Saved changes are recorded, but the draft list could not refresh. Retry the list.",
        ),
      );
      requestAnimationFrame(() => noticeRef.current?.focus());
    });
  const transition = async (
    action: "submit" | "review",
    extra: Record<string, unknown> = {},
  ) => {
    if (!draft) return;
    await perform(
      action === "submit" ? "Submitting…" : "Recording review…",
      async () => {
        setDraft(
          CatalogueDraftResponse.parse(
            await request(`/drafts/${draft.id}/${action}`, "POST", {
              version: draft.version,
              ...extra,
            }),
          ).data,
        );
        setNotice(
          action === "submit"
            ? "Submitted for a different admin to review."
            : "Review recorded.",
        );
        await loadList().catch(() =>
          setError(
            "Saved changes are recorded, but the draft list could not refresh. Retry the list.",
          ),
        );
        requestAnimationFrame(() => noticeRef.current?.focus());
      },
    );
  };
  const startChange = async (input: CatalogueDraftCreate) =>
    perform("Starting…", async () => {
      const data = CatalogueDraftResponse.parse(
        await request("/drafts", "POST", input),
      ).data;
      setDraft(data);
      setCreating(false);
      setDirty(false);
      setFormEpoch((value) => value + 1);
      setNotice(
        data.kind === "ARCHIVE_VARIANT"
          ? "Archive request started. The variant stays public until a different admin approves it."
          : "Correction started. Public catalogue data is unchanged.",
      );
      await loadList().catch(() =>
        setError(
          "Saved changes are recorded, but the draft list could not refresh. Retry the list.",
        ),
      );
      requestAnimationFrame(() => heading.current?.focus());
    });
  const archive = draft?.kind === "ARCHIVE_VARIANT";
  const correction = draft?.kind === "CORRECTION";
  const changes =
    correction && draft.baseDocument
      ? documentChanges(draft.baseDocument, draft.document)
      : null;
  const uncited =
    !!draft && !archive && missingCatalogueSources(draft.document).length > 0;
  const editable =
    creating ||
    !!(
      draft?.isOwner &&
      !archive &&
      ["DRAFT", "REJECTED"].includes(draft.status)
    );
  return (
    <div className="mt-8 grid items-start gap-10 lg:grid-cols-3">
      <section
        aria-label="Catalogue drafts"
        className="space-y-5 lg:col-span-1"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-xl font-semibold">Drafts</h2>
          <Button
            disabled={!!pending}
            onClick={() => {
              if (!discard()) return;
              setDraft(null);
              setCreating(true);
              setDirty(false);
              setFormEpoch((value) => value + 1);
              setError(null);
              setNotice(null);
              setFailure(null);
              requestAnimationFrame(() => heading.current?.focus());
            }}
          >
            New draft
          </Button>
        </div>
        {list ? (
          <>
            <p className="text-sm text-secondary">
              {list.role === "ADMIN"
                ? "All catalogue drafts"
                : "Your catalogue drafts"}
            </p>
            <SelectField
              label="Status"
              value={filter}
              disabled={!!pending}
              onChange={(event) => {
                const status = event.target.value;
                void perform("Filtering drafts…", () =>
                  loadList(undefined, status),
                );
              }}
            >
              <option value="">All statuses</option>
              {CatalogueDraftStatus.options.map((value) => (
                <option key={value} value={value}>
                  {value.replaceAll("_", " ")}
                </option>
              ))}
            </SelectField>
            {list.items.length ? (
              <ul className="divide-y divide-line border-y border-line">
                {list.items.map((item) => (
                  <li key={item.id}>
                    <Button
                      variant="ghost"
                      disabled={!!pending}
                      onClick={() => open(item.id)}
                      className="w-full flex-wrap justify-start rounded-none px-2 py-4 text-left whitespace-normal"
                    >
                      <span className="w-full font-semibold">{item.name}</span>
                      <span className="text-sm font-normal text-secondary">
                        {kindLabels[item.kind ?? "NEW"]} · {statusLabel(item)} ·
                        Revision {item.version}
                      </span>
                    </Button>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState
                title={
                  filter === "IN_REVIEW"
                    ? "Nothing waiting for review"
                    : filter
                      ? "No drafts with this status"
                      : "No drafts yet"
                }
              >
                {filter
                  ? "Choose another status to see other drafts."
                  : "Create a catalogue draft. It stays private until admin approval."}
              </EmptyState>
            )}
            <div className="flex flex-wrap gap-2">
              <Button
                variant="secondary"
                disabled={!!pending}
                onClick={() => {
                  void perform("Refreshing…", () => loadList());
                }}
              >
                Refresh first page
              </Button>
              {list.nextCursor ? (
                <Button
                  variant="secondary"
                  disabled={!!pending}
                  onClick={() => {
                    void perform("Loading more drafts…", () =>
                      loadList(list.nextCursor!),
                    );
                  }}
                >
                  Next page
                </Button>
              ) : null}
            </div>
          </>
        ) : pending ? (
          <Skeleton label="Loading catalogue drafts" />
        ) : (
          <Button
            variant="secondary"
            onClick={() => {
              void perform("Retrying…", async () => {
                const { data, status } = await fetchFirst();
                setList(data);
                setFilter(status);
              });
            }}
          >
            Retry drafts
          </Button>
        )}
      </section>
      <section
        aria-label="Catalogue workspace"
        className="min-w-0 space-y-6 lg:col-span-2"
      >
        <h2
          ref={heading}
          tabIndex={-1}
          className="scroll-mt-24 font-display text-2xl font-semibold"
        >
          {creating
            ? "New catalogue draft"
            : (draft?.document.model.name ?? "Catalogue review")}
        </h2>
        {pending ? (
          <p role="status" className="text-secondary">
            {pending}
          </p>
        ) : null}
        {error ? (
          <ErrorState title="Catalogue action unavailable">
            <span>{error}</span>
            {failure === "signed-out" ? (
              <>
                <span className="mt-2 block">
                  Your session ended. Anything you typed is still on this page.
                  Sign in in a new tab, then try again here.
                </span>
                <Link
                  href={loginHref("/admin/catalogue")}
                  target="_blank"
                  rel="noopener"
                  className={buttonClasses("secondary", "md", "mt-4")}
                >
                  Sign in in a new tab
                </Link>
              </>
            ) : null}
            {failure === "conflict" && draft ? (
              <Button
                variant="secondary"
                disabled={!!pending}
                onClick={() => open(draft.id)}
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
        {draft ? (
          <div className="border-y border-line py-4 text-sm">
            <p className="font-semibold">
              {kindLabels[draft.kind ?? "NEW"]} · {statusLabel(draft)} ·
              Revision {draft.version}
            </p>
            {archive ? (
              <p className="mt-2 wrap-anywhere">
                {draft.status === "PUBLISHED"
                  ? `${draft.document.variants[0]?.name} was removed from public pages.`
                  : draft.status === "REJECTED"
                    ? `${draft.document.variants[0]?.name} stays public. This request is closed. If it is still needed, start a new one from a published draft of this vehicle.`
                    : `Asks to remove ${draft.document.variants[0]?.name} from public pages. Its sources are kept.`}
              </p>
            ) : null}
            {draft.changeNote ? (
              <p className="mt-2 wrap-anywhere">
                Note for the reviewer: {draft.changeNote}
              </p>
            ) : null}
            <p className="mt-2 text-secondary">
              Last changed{" "}
              <time dateTime={draft.updatedAt}>
                {new Intl.DateTimeFormat("en-IN", {
                  dateStyle: "medium",
                  timeStyle: "short",
                  timeZone: "Asia/Kolkata",
                }).format(new Date(draft.updatedAt))}{" "}
                IST
              </time>
            </p>
            <p className="mt-1 break-all text-secondary">
              Account: {draft.lastActorId}
            </p>
            {draft.reviewReason ? (
              <p className="mt-2 wrap-anywhere">
                {archive ? "Rejected" : "Changes requested"}:{" "}
                {draft.reviewReason}
              </p>
            ) : null}
            {dirty && editable ? (
              <p className="mt-2">Unsaved changes. Save before submitting.</p>
            ) : null}
          </div>
        ) : null}
        {draft?.status === "PUBLISHED" && draft.modelId && !archive ? (
          <ChangeForm
            // Reopening after a discard must not keep the old note.
            key={`${draft.id}:${formEpoch}`}
            draft={draft}
            busy={!!pending}
            onStart={startChange}
            onDirty={() => setDirty(true)}
          />
        ) : null}
        {changes ? <ChangeSummary changes={changes} /> : null}
        {creating || draft ? (
          <DraftForm
            key={`${draft?.id ?? "new"}:${draft?.version ?? 0}:${formEpoch}`}
            document={draft?.document}
            disabled={!editable}
            busy={!!pending}
            correction={correction}
            onSave={save}
            onDirty={() => setDirty(true)}
          />
        ) : (
          <EmptyState title="Choose a draft or start a new one">
            Editors prepare specifications and citations. A different admin
            reviews the submitted revision before publication.
          </EmptyState>
        )}
        {draft?.isOwner && draft.status === "DRAFT" ? (
          <div className="border-t border-line pt-6">
            <p className="mb-4 text-sm text-secondary">
              {archive
                ? "The variant stays public until a different admin approves this request."
                : uncited
                  ? "Some stated specifications still need citations."
                  : changes?.length === 0
                    ? "Change at least one value and save before submitting."
                    : "Every stated specification has a citation ready for admin review."}
            </p>
            <Button
              disabled={!!pending || dirty || uncited || changes?.length === 0}
              onClick={() => {
                void transition("submit");
              }}
            >
              Submit for review
            </Button>
          </div>
        ) : null}
        {draft?.canReview ? (
          <CatalogueReviewForm
            key={`${draft.id}:${draft.version}`}
            draft={draft}
            busy={!!pending}
            onReview={(input) => transition("review", input)}
          />
        ) : null}
      </section>
    </div>
  );
}
