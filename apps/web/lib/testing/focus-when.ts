/**
 * The focused element at the instant `ready` first holds, before anything else
 * runs. Call it before the action. A passive effect has not run by then, so
 * this catches focus that trails the result on screen without a timing gamble.
 */
export function focusWhen(ready: () => unknown) {
  return new Promise<Element | null>((resolve) => {
    const observer = new MutationObserver(() => {
      if (!ready()) return;
      observer.disconnect();
      resolve(document.activeElement);
    });
    observer.observe(document.body, {
      childList: true,
      characterData: true,
      subtree: true,
    });
  });
}
