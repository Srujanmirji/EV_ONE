"use client";

import { Button, buttonClasses, ErrorState } from "@evone/ui";
import "./globals.css";

/** Replaces the root layout, so it brings its own document and styles. */
export default function GlobalError({ retry }: { retry: () => void }) {
  return (
    <html lang="en-IN">
      <body className="flex min-h-svh flex-col">
        <title>Something went wrong · EVONE</title>
        <main className="mx-auto w-full max-w-content flex-1 px-4 py-14 sm:px-8">
          <h1 className="sr-only">Something went wrong</h1>
          <ErrorState
            title="EVONE could not show this page"
            action={
              <div className="flex flex-wrap gap-3">
                <Button onClick={retry}>Try again</Button>
                {/* A full load, not client navigation: the root itself failed. */}
                {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
                <a href="/" className={buttonClasses("secondary")}>
                  Go to the home page
                </a>
              </div>
            }
          >
            Try again, or go back to the home page.
          </ErrorState>
        </main>
      </body>
    </html>
  );
}
