import { Store } from "@tanstack/react-store";
import { useSyncExternalStore } from "react";

export type AppearanceMode = "light" | "dark" | "system";

/** The key the Dashboard uses too, so a choice made on one carries to the other on the same host. */
export const APPEARANCE_STORAGE_KEY = "davloom-appearance";

/**
 * Runs in <head>, before <body> is parsed: the theme's colors follow `data-theme` on <html>, so the
 * first paint shows the stored mode instead of flashing the other one.
 */
export const APPEARANCE_SCRIPT = `try{var m=localStorage.getItem(${JSON.stringify(APPEARANCE_STORAGE_KEY)});if(m==="light"||m==="dark"){var h=document.documentElement;h.setAttribute("data-theme",m);h.style.colorScheme=m}}catch(e){}`;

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

export const setAppearanceMode = (mode: AppearanceMode): void => {
  store.setState(() => mode);
  document.documentElement.style.colorScheme = mode === "system" ? "" : mode;
  try {
    if (mode === "system") localStorage.removeItem(APPEARANCE_STORAGE_KEY);
    else localStorage.setItem(APPEARANCE_STORAGE_KEY, mode);
  } catch {
    // Storage may be off; the choice still holds until the page closes.
  }
};
