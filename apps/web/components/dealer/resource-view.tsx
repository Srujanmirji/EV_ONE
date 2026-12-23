"use client";

import { Button, ErrorState, Skeleton } from "@evone/ui";
import type { ReactNode } from "react";

export function ResourceView<T>({
  resource,
  label,
  children,
}: {
  resource: { data: T | null; error: string | null; retry: () => void };
  label: string;
  children: (data: T) => ReactNode;
}) {
  const { data, error, retry } = resource;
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
    <>
      {error ? (
        <p role="alert" className="text-sm font-medium text-danger">
          {error}
        </p>
      ) : null}
      {children(data)}
    </>
  );
}
