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
  useEffect(() => {
    if (busy) acted.current = true;
    // The button that was used may be gone; keep keyboard users in this list.
    else if (acted.current && document.activeElement === document.body)
      region.current?.focus();
  }, [busy, data]);
  if (data === null)
    return error ? (
      <ErrorState
        title={`${label} unavailable`}
        headingLevel={3}
        action={<Button onClick={retry}>Try again</Button>}
      >
        {error}
      </ErrorState>
    ) : (
      <Skeleton label={`Loading ${label.toLowerCase()}`} />
    );
  return (
    <div ref={region} tabIndex={-1} className="flex flex-col gap-4">
      {error ? (
        <p role="alert" className="text-sm font-medium text-danger">
          {error}
        </p>
      ) : null}
      {children(data)}
    </div>
  );
}
