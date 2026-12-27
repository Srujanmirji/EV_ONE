"use client";

import { useCallback, useEffect, useState } from "react";
import { privateRequest } from "@/components/leads/request";

/** For the lists whose cursor travels in `meta`. Call outside render. */
export const withCursor = <T>(schema: {
  parse(input: unknown): {
    data: T[];
    meta: { nextCursor?: string | null | undefined };
  };
}) => ({
  parse: (input: unknown) => {
    const { data, meta } = schema.parse(input);
    return { data: { rows: data, nextCursor: meta.nextCursor ?? null } };
  },
});

/** Loads one private resource; `run` performs a change and then reloads. */
export function useResource<T>(
  url: string,
  schema: { parse(input: unknown): { data: T } },
) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [version, setVersion] = useState(0);
  const [shownUrl, setShownUrl] = useState(url);
  const reload = useCallback(() => setVersion((v) => v + 1), []);

  // Another page or filter: show loading, not the old rows or their error.
  if (shownUrl !== url) {
    setShownUrl(url);
    setData(null);
    setError(null);
  }

  useEffect(() => {
    let active = true;
    privateRequest(url)
      .then((body) => schema.parse(body).data)
      .then(
        (rows) => {
          if (active) setData(rows);
        },
        (cause: unknown) => {
          if (!active) return;
          // Stale private rows must not outlive revoked access.
          setData(null);
          setError(cause instanceof Error ? cause.message : "Retry shortly.");
        },
      );
    return () => {
      active = false;
    };
  }, [url, schema, version]);

  const run = async (path: string, body: unknown = {}) => {
    setBusy(true);
    setError(null);
    try {
      return await privateRequest(path, "POST", body);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Retry shortly.");
      return null;
    } finally {
      reload();
      setBusy(false);
    }
  };
  const retry = () => {
    setError(null);
    reload();
  };
  return { data, error, busy, run, retry };
}
