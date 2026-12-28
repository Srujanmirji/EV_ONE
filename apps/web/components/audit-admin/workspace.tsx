"use client";

import { type FormEvent, useEffect, useRef, useState } from "react";
import {
  Button,
  EmptyState,
  ErrorState,
  SelectField,
  Skeleton,
  TextField,
} from "@evone/ui";
import {
  AdminAuditQuery,
  AuditAction,
  AuditEventListResponse,
  AuditOutcome,
} from "@evone/contracts";
import { RequestError } from "@/components/leads/request";

/** GET only; `query` is empty or starts with "?". */
export type AuditRequestFn = (query: string) => Promise<unknown>;

type List = ReturnType<typeof AuditEventListResponse.parse>["data"];
interface Query {
  filters: Record<string, string>;
  cursor?: string;
}

const blank = {
  action: "",
  outcome: "",
  actorId: "",
  resourceId: "",
  from: "",
  to: "",
};
type Draft = typeof blank;
type Errors = Partial<Record<keyof Draft, string>>;

const columns = [
  "Time (IST)",
  "Action",
  "Outcome",
  "Actor ID",
  "Record ID",
  "Request ID",
];

const words = (code: string) =>
  code.charAt(0) + code.slice(1).toLowerCase().replaceAll("_", " ");

const time = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium",
  timeStyle: "medium",
  timeZone: "Asia/Kolkata",
});

/**
 * Midnight in India, `days` after the picked date. A date JavaScript cannot
 * read (a five-digit year) goes through unchanged, for the contract to refuse.
 */
const midnight = (date: string, days = 0) => {
  const time = Date.parse(`${date}T00:00:00+05:30`) + days * 86_400_000;
  return Number.isNaN(time) ? date : new Date(time).toISOString();
};

/** Only filled fields are sent. The API excludes `to`, so send the next day. */
const toFilters = (draft: Draft) =>
  Object.fromEntries(
    Object.entries({
      ...draft,
      actorId: draft.actorId.trim(),
      resourceId: draft.resourceId.trim(),
      from: draft.from && midnight(draft.from),
      to: draft.to && midnight(draft.to, 1),
    }).filter(([, value]) => value),
  );

export function AuditWorkspace({ request }: { request: AuditRequestFn }) {
  const [draft, setDraft] = useState(blank);
  const [errors, setErrors] = useState<Errors>({});
  const [query, setQuery] = useState<Query>({ filters: {} });
  const [result, setResult] = useState<{
    query: Query;
    list?: List;
    error?: string;
  } | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    let active = true;
    const search = new URLSearchParams({
      ...query.filters,
      ...(query.cursor ? { cursor: query.cursor } : {}),
    }).toString();
    request(search ? `?${search}` : "")
      .then((body) => AuditEventListResponse.parse(body).data)
      .then(
        (list) => {
          if (active) setResult({ query, list });
        },
        (cause: unknown) => {
          if (active)
            setResult({
              query,
              error:
                cause instanceof RequestError
                  ? cause.message
                  : "Check your connection and try again.",
            });
        },
      );
    return () => {
      active = false;
    };
  }, [query, request]);

  // A result for an earlier query is never shown: that is the loading state.
  const current = result?.query === query ? result : null;

  const apply = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const filters = toFilters(draft);
    const invalid = (
      AdminAuditQuery.safeParse(filters).error?.issues ?? []
    ).map((issue) => issue.path[0] as keyof Draft);
    setErrors(
      Object.fromEntries(
        invalid.map((field) => [
          field,
          field === "from" || field === "to"
            ? "Enter a valid date."
            : "Enter a full ID, or leave this empty.",
        ]),
      ),
    );
    if (!invalid.length) return setQuery({ filters });
    event.currentTarget
      .querySelector<HTMLElement>(`[name="${invalid[0]}"]`)
      ?.focus();
  };

  /** Keeps focus in the results, as the pressed button may go away. */
  const show = (next: Query) => {
    headingRef.current?.focus();
    setQuery(next);
  };

  const field = (name: keyof Draft) => ({
    name,
    value: draft[name],
    error: errors[name],
    onChange: (event: { target: { value: string } }) =>
      setDraft({ ...draft, [name]: event.target.value }),
  });

  return (
    <div className="space-y-8">
      <form noValidate onSubmit={apply} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <SelectField label="Action" {...field("action")}>
            <option value="">Any action</option>
            {AuditAction.options.map((value) => (
              <option key={value} value={value}>
                {words(value)}
              </option>
            ))}
          </SelectField>
          <SelectField label="Outcome" {...field("outcome")}>
            <option value="">Any outcome</option>
            {AuditOutcome.options.map((value) => (
              <option key={value} value={value}>
                {words(value)}
              </option>
            ))}
          </SelectField>
          <TextField
            label="Actor ID"
            autoComplete="off"
            spellCheck={false}
            {...field("actorId")}
          />
          <TextField
            label="Record ID"
            autoComplete="off"
            spellCheck={false}
            {...field("resourceId")}
          />
          <TextField label="From date (IST)" type="date" {...field("from")} />
          <TextField label="To date (IST)" type="date" {...field("to")} />
        </div>
        <div className="flex flex-wrap gap-3">
          <Button type="submit">Apply filters</Button>
          <Button
            variant="secondary"
            onClick={() => {
              setDraft(blank);
              setErrors({});
              setQuery({ filters: {} });
            }}
          >
            Clear filters
          </Button>
        </div>
      </form>

      <section aria-labelledby="audit-events" className="space-y-4">
        <h2
          id="audit-events"
          ref={headingRef}
          tabIndex={-1}
          className="scroll-mt-24 font-display text-xl font-semibold"
        >
          Events
        </h2>
        {!current ? (
          <Skeleton label="Loading audit events" />
        ) : !current.list ? (
          <ErrorState
            headingLevel={3}
            title="Audit log did not load"
            action={
              <Button onClick={() => show({ ...query })}>Try again</Button>
            }
          >
            {current.error}
          </ErrorState>
        ) : current.list.items.length ? (
          <>
            <p role="status" className="text-sm text-secondary">
              Events on this page: {current.list.items.length}
            </p>
            <p className="text-sm text-secondary lg:hidden">
              Scroll the table sideways to see every column.
            </p>
            {/* relative: clips the screen-reader caption to this scroller. */}
            <div
              role="region"
              aria-labelledby="audit-caption"
              tabIndex={0}
              className="relative w-full min-w-0 overflow-x-auto rounded-card border border-line bg-paper focus-visible:outline-2"
            >
              <table className="w-full min-w-[56rem] border-collapse text-left text-sm">
                <caption id="audit-caption" className="sr-only">
                  Audit events, newest first
                </caption>
                <thead>
                  <tr className="border-b border-line">
                    {columns.map((column) => (
                      <th
                        key={column}
                        scope="col"
                        className="p-3 text-secondary"
                      >
                        {column}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {current.list.items.map((item) => (
                    <tr
                      key={item.id}
                      className="border-b border-line align-top last:border-0"
                    >
                      <td className="p-3 whitespace-nowrap">
                        {time.format(new Date(item.createdAt))}
                      </td>
                      <td className="p-3">{words(item.action)}</td>
                      <td
                        className={
                          item.outcome === "DENIED"
                            ? "p-3 font-semibold text-danger"
                            : "p-3"
                        }
                      >
                        {words(item.outcome)}
                      </td>
                      <td className="p-3 font-mono text-xs break-all">
                        {item.actorId ?? "Unknown"}
                      </td>
                      <td className="p-3 font-mono text-xs break-all">
                        {item.resourceId ?? "None"}
                      </td>
                      <td className="p-3 font-mono text-xs break-all">
                        {item.requestId}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        ) : (
          <EmptyState headingLevel={3} title="No matching events">
            Change or clear the filters to see more.
          </EmptyState>
        )}
        <div className="flex flex-wrap gap-3">
          {query.cursor ? (
            <Button
              variant="secondary"
              onClick={() => show({ filters: query.filters })}
            >
              Newest events
            </Button>
          ) : null}
          {current?.list?.nextCursor ? (
            <Button
              variant="secondary"
              onClick={() =>
                show({
                  filters: query.filters,
                  cursor: current.list!.nextCursor!,
                })
              }
            >
              Next page
            </Button>
          ) : null}
        </div>
      </section>
    </div>
  );
}
