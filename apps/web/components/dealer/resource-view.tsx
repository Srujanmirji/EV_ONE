"use client";

import { Button, ErrorState, Skeleton } from "@evone/ui";
import { useEffect, useRef, type ReactNode } from "react";

export function ResourceView<T>({
  resource,
  label,
  children,
}: {
  resource: {
    data: T | null;
    error: string | null;
    busy: boolean;
    retry: () => void;
  };
  label: string;
  children: (data: T) => ReactNode;
}) {
  const { data, error, busy, retry } = resource;
  const region = useRef<HTMLDivElement>(null);
  const acted = useRef(false);
  const loaded = useRef(false);
  useEffect(() => {
    // A change of page unloads the list, as an action can remove its button.
    if (busy || (data === null && loaded.current)) acted.current = true;
    if (data !== null) loaded.current = true;
    // The button that was used may be gone; keep keyboard users in this list.
    if (!busy && acted.current && document.activeElement === document.body)
      region.current?.focus();
  }, [busy, data]);
  return (
    <div ref={region} tabIndex={-1} className="flex flex-col gap-4">
      {data === null ? (
        error ? (
          <ErrorState
            title={`${label} unavailable`}
            headingLevel={3}
            action={<Button onClick={retry}>Try again</Button>}
          >
            {error}
          </ErrorState>
        ) : (
          <Skeleton label={`Loading ${label.toLowerCase()}`} />
        )
      ) : (
        <>
          {error ? (
            <p role="alert" className="text-sm font-medium text-danger">
              {error}
            </p>
          ) : null}
          {children(data)}
        </>
      )}
    </div>
  );
}

/** Sits outside the list, so "First page" survives a page that fails to load. */
export function Pager({
  cursor,
  nextCursor,
  onPage,
}: {
  cursor: string | null;
  nextCursor: string | null | undefined;
  onPage: (cursor: string | null) => void;
}) {
  if (!cursor && !nextCursor) return null;
  return (
    <div className="flex flex-wrap gap-2">
      {cursor ? (
        <Button variant="secondary" onClick={() => onPage(null)}>
          First page
        </Button>
      ) : null}
      {nextCursor ? (
        <Button variant="secondary" onClick={() => onPage(nextCursor)}>
          Next page
        </Button>
      ) : null}
    </div>
  );
}
