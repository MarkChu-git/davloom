import { flushSync } from "react-dom";
import type { AppearanceMode, DocsAppearance } from "./host";

/**
 * Shows a mode. With `transition` the browser fades the page from the old colors to the new ones,
 * as Fumadocs does, unless it has no View Transitions or the reader asked for less motion.
 */
export const changeMode = (
  appearance: DocsAppearance,
  mode: AppearanceMode,
  transition: boolean,
): void => {
  if (
    transition &&
    typeof document.startViewTransition === "function" &&
    !window.matchMedia("(prefers-reduced-motion: reduce)").matches
  ) {
    document.startViewTransition(() => flushSync(() => appearance.setMode(mode)));
  } else {
    appearance.setMode(mode);
  }
};
