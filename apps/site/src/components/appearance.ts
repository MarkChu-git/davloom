import { Store } from "@tanstack/react-store";
import { useSyncExternalStore } from "react";

type AppearanceMode = "light" | "dark" | "system";

/** The key the Dashboard uses too, so a choice made on one carries to the other on the same host. */
const APPEARANCE_STORAGE_KEY = "davloom-appearance";

/**
 * Runs in <head>, before <body> is parsed: the theme's colors follow `data-theme` on <html>, so the
 * first paint shows the stored mode instead of flashing the other one. Hydration then renders the
 * page once as if no mode was stored, which makes Astryx's Theme remove `data-theme` until the
 * stored mode reaches it a moment later; the observer puts it back before the browser paints, so
 * a visitor who chose light on a browser that prefers dark never sees the page turn dark.
 */
export const APPEARANCE_SCRIPT = `try{var k=${JSON.stringify(APPEARANCE_STORAGE_KEY)},h=document.documentElement,w=function(){var m=localStorage.getItem(k);return m==="light"||m==="dark"?m:null},a=function(){var m=w();if(m){if(h.getAttribute("data-theme")!==m)h.setAttribute("data-theme",m);if(h.style.colorScheme!==m)h.style.colorScheme=m}};a();new MutationObserver(a).observe(h,{attributes:true,attributeFilter:["data-theme","style"]})}catch(e){}`;

const readStoredMode = (): AppearanceMode => {
  try {
    const stored = localStorage.getItem(APPEARANCE_STORAGE_KEY);
    return stored === "light" || stored === "dark" ? stored : "system";
  } catch {
    return "system";
  }
};

const store = new Store<AppearanceMode>(
  typeof window === "undefined" ? "system" : readStoredMode(),
);

const subscribe = (onChange: () => void) => store.subscribe(onChange).unsubscribe;

/** The mode in use. The prerender has no storage, so it renders "system" and the stored mode follows. */
export const useAppearanceMode = (): AppearanceMode =>
  useSyncExternalStore(
    subscribe,
    () => store.state,
    () => "system",
  );

/** Shows a mode: the store, which the page reads, and the color scheme of <html>. */
const showMode = (mode: AppearanceMode): void => {
  store.setState(() => mode);
  document.documentElement.style.colorScheme = mode === "system" ? "" : mode;
};

export const setAppearanceMode = (mode: AppearanceMode): void => {
  showMode(mode);
  try {
    if (mode === "system") localStorage.removeItem(APPEARANCE_STORAGE_KEY);
    else localStorage.setItem(APPEARANCE_STORAGE_KEY, mode);
  } catch {
    // Storage may be off; the choice still holds until the page closes.
  }
};

// A choice made in another tab of this site reaches the others as a `storage` event, so that the
// store, the glyph and the next click agree with what the page shows, whose stored mode the
// script in <head> keeps applying. The event also says so when the storage was cleared (key null).
if (typeof window !== "undefined") {
  window.addEventListener("storage", (event) => {
    if (event.key === null || event.key === APPEARANCE_STORAGE_KEY) showMode(readStoredMode());
  });
}
