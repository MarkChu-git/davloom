import { Store } from "@tanstack/react-store";
import { useSyncExternalStore } from "react";
import type { AppearanceMode, DocsAppearance } from "./host";

/** The color mode of a page: what the host keeps, the script of its <head> and the hook the page reads. */
export interface Appearance extends DocsAppearance {
  /** The mode in use, as a hook: it re-renders the caller when the mode changes. */
  readonly useMode: () => AppearanceMode;
  /**
   * Runs in <head>, before <body> is parsed: the theme's colors follow `data-theme` on <html>, so
   * the first paint shows the stored mode instead of flashing the other one. Hydration then
   * renders the page once as if no mode was stored, which makes Astryx's Theme remove
   * `data-theme` until the stored mode reaches it a moment later; the observer puts it back before
   * the browser paints, so a visitor who chose light on a browser that prefers dark never sees the
   * page turn dark.
   */
  readonly script: string;
}

/** The mode the prerender shows: it has no storage, so it renders "system" and the stored mode follows. */
export const prerenderedMode = (): AppearanceMode => "system";

const scriptFor = (storageKey: string): string =>
  `try{var k=${JSON.stringify(storageKey)},h=document.documentElement,w=function(){var m=localStorage.getItem(k);return m==="light"||m==="dark"?m:null},a=function(){var m=w();if(m){if(h.getAttribute("data-theme")!==m)h.setAttribute("data-theme",m);if(h.style.colorScheme!==m)h.style.colorScheme=m}};a();new MutationObserver(a).observe(h,{attributes:true,attributeFilter:["data-theme","style"]})}catch(e){}`;

/**
 * Keeps the page's color mode in `storageKey` of this browser, so a choice made on one page of a
 * site carries to the others on the same host (and to any app that uses the same key). Call it once,
 * where the module loads: the mode is read from storage here and a choice made in another tab
 * reaches this one for as long as the page lives.
 */
export const createAppearance = (storageKey: string): Appearance => {
  const readStoredMode = (): AppearanceMode => {
    try {
      const stored = localStorage.getItem(storageKey);
      return stored === "light" || stored === "dark" ? stored : "system";
    } catch {
      return "system";
    }
  };

  const store = new Store<AppearanceMode>(
    typeof window === "undefined" ? "system" : readStoredMode(),
  );

  const subscribe = (onChange: () => void) => store.subscribe(onChange).unsubscribe;
  const getMode = () => store.state;

  /** Shows a mode: the store, which the page reads, and the color scheme of <html>. */
  const showMode = (mode: AppearanceMode): void => {
    store.setState(() => mode);
    document.documentElement.style.colorScheme = mode === "system" ? "" : mode;
  };

  // A choice made in another tab of this site reaches the others as a `storage` event, so that the
  // store, the glyph and the next click agree with what the page shows, whose stored mode the
  // script in <head> keeps applying. The event also says so when the storage was cleared (key null).
  if (typeof window !== "undefined") {
    window.addEventListener("storage", (event) => {
      if (event.key === null || event.key === storageKey) showMode(readStoredMode());
    });
  }

  return {
    script: scriptFor(storageKey),
    subscribe,
    getMode,
    useMode: () => useSyncExternalStore(subscribe, getMode, prerenderedMode),
    setMode: (mode) => {
      showMode(mode);
      try {
        if (mode === "system") localStorage.removeItem(storageKey);
        else localStorage.setItem(storageKey, mode);
      } catch {
        // Storage may be off; the choice still holds until the page closes.
      }
    },
  };
};
