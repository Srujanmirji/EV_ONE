"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { privateRequest, RequestError } from "@/components/leads/request";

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
  // Set while the reload follows a failed change: the typed form must stay.
  const changeFailed = useRef(false);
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
          // Stale private rows must not outlive revoked access, nor stand in
          // for a saved change, which would invite sending it again.
          const refused =
            cause instanceof RequestError &&
            [401, 403, 404].includes(cause.status);
          if (refused || !changeFailed.current) setData(null);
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
    changeFailed.current = false;
    let expired = false;
    try {
      return await privateRequest(path, "POST", body);
    } catch (cause) {
      changeFailed.current = true;
      expired = cause instanceof RequestError && cause.status === 401;
      setError(cause instanceof Error ? cause.message : "Retry shortly.");
      return null;
    } finally {
      // Signed out: a reload would only unmount the form. Signing in from
      // another tab lets the same form be sent again.
      if (!expired) reload();
      setBusy(false);
    }
  };
  const retry = () => {
    setError(null);
    changeFailed.current = false;
    reload();
  };
  return { data, error, busy, run, retry };
}
