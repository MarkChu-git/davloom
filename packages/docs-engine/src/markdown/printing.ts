import { useSyncExternalStore } from "react";
import { flushSync } from "react-dom";

// Whether the page is being printed: from the browser's `beforeprint` to its `afterprint`, and
// while the `print` media query matches (a print preview). Content that a reader opens by hand
// (accordions, tabs) shows all of itself then, as Fumadocs' guide to exporting a PDF has its
// accordions print their title and their content.
//
// One flag for the whole page, not one per component: an accordion inside a tab that only
// appears because the page is printing mounts after the event, and must print open too.

let printing = false;
const subscribers = new Set<() => void>();
/** The print media query of the window, while any block asks whether it prints. */
let media: MediaQueryList | undefined;

const set = (value: boolean) => {
  if (value === printing) return;
  printing = value;
  // The page is laid out for print right after `beforeprint`: the change is drawn first.
  flushSync(() => {
    for (const subscriber of subscribers) subscriber();
  });
};

const start = () => set(true);
const end = () => set(false);
const change = (event: MediaQueryListEvent) => set(event.matches);

const listen = () => {
  media = typeof window.matchMedia === "function" ? window.matchMedia("print") : undefined;
  window.addEventListener("beforeprint", start);
  window.addEventListener("afterprint", end);
  // Safari before 14 has only the older `addListener` on a media query.
  if (typeof media?.addEventListener === "function") media.addEventListener("change", change);
  else media?.addListener(change);
  printing = media?.matches === true;
};

const unlisten = () => {
  window.removeEventListener("beforeprint", start);
  window.removeEventListener("afterprint", end);
  if (typeof media?.removeEventListener === "function") media.removeEventListener("change", change);
  else media?.removeListener(change);
  media = undefined;
  printing = false;
};

const subscribe = (subscriber: () => void) => {
  subscribers.add(subscriber);
  if (subscribers.size === 1) listen();
  return () => {
    subscribers.delete(subscriber);
    if (subscribers.size === 0) unlisten();
  };
};

/** True while the page is being printed; false on the server and before the first print. */
export const usePrinting = (): boolean =>
  useSyncExternalStore(
    subscribe,
    () => printing,
    () => false,
  );
