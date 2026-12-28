import { useState, useSyncExternalStore } from "react";

// Keeps what was typed across the trip to sign-in. Never consent or email.
// Sign-out clears these keys. Storage can be blocked; forms then work without.
export function readDraft(key: string) {
  try {
    return sessionStorage.getItem(key) ?? "";
  } catch {
    return "";
  }
}
function writeDraft(key: string, text: string) {
  try {
    if (text) sessionStorage.setItem(key, text);
    else sessionStorage.removeItem(key);
  } catch {}
}
const noSubscription = () => () => {};

/** The text of one field and how to change it; setting "" drops the draft. */
export function useSessionDraft(key: string) {
  // Empty on the server, so the stored draft appears without a hydration clash.
  const stored = useSyncExternalStore(
    noSubscription,
    () => readDraft(key),
    () => "",
  );
  const [typed, setTyped] = useState<string | null>(null);
  const setDraft = (text: string) => {
    setTyped(text);
    writeDraft(key, text);
  };
  return [typed ?? stored, setDraft] as const;
}
