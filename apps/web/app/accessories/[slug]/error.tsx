"use client";

import { Button, ErrorState } from "@evone/ui";

export default function AccessoryError({ retry }: { retry: () => void }) {
  return (
    <main
      id="main"
      tabIndex={-1}
      className="mx-auto w-full max-w-content flex-1 px-4 py-14 sm:px-8"
    >
      <h1 className="sr-only">EV accessory</h1>
      <ErrorState
        title="This accessory could not be loaded"
        action={<Button onClick={retry}>Try again</Button>}
      >
        Try loading the accessory again.
      </ErrorState>
    </main>
  );
}
