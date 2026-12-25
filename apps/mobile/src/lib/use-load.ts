import { useCallback, useEffect, useRef, useState } from "react";
import { NotFoundError, type Page } from "./api";

export interface Failure {
  message: string;
  notFound: boolean;
}

const failure = (error: unknown): Failure => ({
  message: error instanceof Error ? error.message : "Something went wrong.",
  notFound: error instanceof NotFoundError,
});

/**
 * Loads on mount and whenever `key` changes. An answer for an older key or
 * attempt is dropped, so a slow request cannot overwrite a newer filter.
 */
export function useLoad<T>(load: () => Promise<T>, key: string) {
  const [attempt, setAttempt] = useState(0);
  const id = `${key}#${attempt}`;
  const [result, setResult] = useState<{
    id: string;
    data?: T;
    error?: Failure;
  }>();
  const latest = useRef(load);
  useEffect(() => {
    latest.current = load;
  });
  useEffect(() => {
    let current = true;
    latest.current().then(
      (data) => current && setResult({ id, data }),
      (error: unknown) => current && setResult({ id, error: failure(error) }),
    );
    return () => {
      current = false;
    };
  }, [id]);
  const fresh = result?.id === id ? result : undefined;
  return {
    data: fresh?.data,
    error: fresh?.error,
    loading: !fresh,
    reload: useCallback(() => setAttempt((n) => n + 1), []),
  };
}

/** `useLoad` for a cursor list, with "load more". */
export function usePaged<P extends Page<unknown>>(
  load: (cursor?: string) => Promise<P>,
  key: string,
) {
  type T = P["items"][number];
  const first = useLoad(() => load(), key);
  const [more, setMore] = useState<{
    base: P;
    items: T[];
    next: string | null;
    error?: Failure;
    busy?: boolean;
  }>();
  // Extra pages belong to one first page; a new first page discards them.
  const extra = more && more.base === first.data ? more : undefined;
  const next = extra ? extra.next : (first.data?.next ?? null);

  const loadMore = () => {
    const base = first.data;
    if (!base || !next || extra?.busy) return;
    const items = extra?.items ?? [];
    setMore({ base, items, next, busy: true });
    load(next).then(
      (page) =>
        setMore((now) =>
          now?.base === base
            ? { base, items: [...items, ...page.items], next: page.next }
            : now,
        ),
      (error: unknown) =>
        setMore((now) =>
          now?.base === base
            ? { base, items, next, error: failure(error) }
            : now,
        ),
    );
  };

  return {
    ...first,
    items: (first.data
      ? [...first.data.items, ...(extra?.items ?? [])]
      : []) as T[],
    hasMore: next !== null,
    loadingMore: extra?.busy ?? false,
    moreError: extra?.error,
    loadMore,
  };
}
