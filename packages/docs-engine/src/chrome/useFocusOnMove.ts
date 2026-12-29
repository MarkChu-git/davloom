import { useEffect, useRef } from "react";

/**
 * Moves the focus to the page once the reader has followed a link to another one. The frame stays
 * when the page changes, so the focus would stay on the link they followed in the sidebar, and a
 * keyboard or a screen reader would have the rest of the sidebar to pass before the new page. A
 * control that is not a link keeps the focus: the search and the language menu give it back to the
 * button that opened them. The page does not scroll for it, which is the router's to do.
 */
export const useFocusOnMove = (pathname: string): void => {
  const shown = useRef(pathname);
  useEffect(() => {
    if (shown.current === pathname) return;
    shown.current = pathname;
    if (document.activeElement?.closest("a[href]") == null) return;
    document.querySelector<HTMLElement>("[role=main]")?.focus({ preventScroll: true });
  }, [pathname]);
};
