"use client";

import { Button } from "@evone/ui";
import { useState } from "react";

/** The platform share sheet where there is one, otherwise copy the link. */
export function ShareButton({ title }: { title: string }) {
  const [status, setStatus] = useState("");

  async function share() {
    setStatus("");
    const url = `${window.location.origin}${window.location.pathname}`;
    if (navigator.share) {
      try {
        await navigator.share({ title, url });
        return;
      } catch (error) {
        // Closing the sheet is not a failure; anything else falls back to copy.
        if (error instanceof DOMException && error.name === "AbortError")
          return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setStatus("Link copied.");
    } catch {
      setStatus("Could not copy the link. Copy it from the address bar.");
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button type="button" variant="secondary" onClick={() => void share()}>
        Share
      </Button>
      <p role="status" className="text-sm text-secondary">
        {status}
      </p>
    </div>
  );
}
