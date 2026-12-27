"use client";

import { Button, buttonClasses, ErrorState } from "@evone/ui";
import Link from "next/link";

/** Never renders the error itself: it can carry internal details. */
export default function AppError({ retry }: { retry: () => void }) {
  return (
    <main
      id="main"
      tabIndex={-1}
      className="mx-auto w-full max-w-content flex-1 px-4 py-14 sm:px-8"
    >
      <h1 className="sr-only">Something went wrong</h1>
      <ErrorState
        title="This page could not be shown"
        action={
          <div className="flex flex-wrap gap-3">
            <Button onClick={retry}>Try again</Button>
            <Link href="/" className={buttonClasses("secondary")}>
              Go to the home page
            </Link>
          </div>
        }
      >
        Try again, or go back to the home page.
      </ErrorState>
    </main>
  );
}
