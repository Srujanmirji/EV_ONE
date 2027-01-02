import { useEffect } from "react";

/** Asks before unsaved work is left: reload, tab close or an in-app link. */
export function useUnsavedGuard(active: boolean) {
  useEffect(() => {
    if (!active) return;
    const guard = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    // In-app links do not fire beforeunload. Capture phase, to run before them.
    // shortcut: browser Back and Forward are not asked about; the App Router
    // has no hook to cancel them.
    const follow = (event: MouseEvent) => {
      const link = (event.target as Element).closest("a[href]");
      if (
        !link ||
        link.getAttribute("target") === "_blank" ||
        link.getAttribute("href")!.startsWith("#") ||
        link.hasAttribute("download") ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        window.confirm("Leave without saving your changes?")
      )
        return;
      event.preventDefault();
      event.stopPropagation();
    };
    window.addEventListener("beforeunload", guard);
    document.addEventListener("click", follow, true);
    return () => {
      window.removeEventListener("beforeunload", guard);
      document.removeEventListener("click", follow, true);
    };
  }, [active]);
}
