import { useSyncExternalStore } from "react";

export type Scheme = "light" | "dark";

const named = (value: string | null | undefined): Scheme | null => {
  const text = value?.trim().toLowerCase();
  return text === "light" || text === "dark" ? text : null;
};

/** The page's scheme: the inline `color-scheme`, then `data-theme`, then the media query. */
export const resolveScheme = (
  inlineScheme: string | null | undefined,
  dataTheme: string | null | undefined,
  prefersDark: boolean,
): Scheme => named(inlineScheme) ?? named(dataTheme) ?? (prefersDark ? "dark" : "light");

const media = (): MediaQueryList | null =>
  typeof window.matchMedia === "function"
    ? window.matchMedia("(prefers-color-scheme: dark)")
    : null;

const read = (): Scheme => {
  const root = document.documentElement;
  return resolveScheme(
    root.style.colorScheme,
    root.getAttribute("data-theme"),
    media()?.matches ?? false,
  );
};

const subscribe = (onChange: () => void) => {
  const dark = media();
  const observer = typeof MutationObserver === "function" ? new MutationObserver(onChange) : null;
  observer?.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["style", "data-theme"],
  });
  dark?.addEventListener("change", onChange);
  return () => {
    observer?.disconnect();
    dark?.removeEventListener("change", onChange);
  };
};

/** The scheme the page shows now, and again whenever the visitor or the browser changes it. */
export const usePageScheme = (): Scheme => useSyncExternalStore(subscribe, read, () => "dark");
