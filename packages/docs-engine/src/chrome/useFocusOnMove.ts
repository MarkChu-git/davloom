import { useEffect, useRef } from "react";
import { decoded } from "./useSettledFragment";

/**
 * Makes the next Tab go on from an element that itself takes no focus, such as a heading: the
 * browser starts from the last place that had the focus, so the element has it for a moment.
 */
const goOnFrom = (element: HTMLElement): void => {
  const isFocusable = element.hasAttribute("tabindex");
  if (!isFocusable) element.setAttribute("tabindex", "-1");
  element.focus({ preventScroll: true });
  element.blur();
  if (!isFocusable) element.removeAttribute("tabindex");
};

/**
 * Goes on from the part of the page with this id, now and when the page that has it is drawn: the
 * address changes first, and the page before may have a part of the same name. A reader who has
 * put the focus somewhere meanwhile keeps it there. Answers the function that stops waiting.
 */
const goOnFromPart = (main: HTMLElement, id: string): (() => void) => {
  let last: HTMLElement | null = null;
  const look = () => {
    const part = document.getElementById(id);
    if (part === last || part === null || document.activeElement !== document.body) return;
    last = part;
    goOnFrom(part);
  };
  const observer = new MutationObserver(look);
  observer.observe(main, { childList: true, subtree: true });
  look();
  return () => observer.disconnect();
};

/**
 * Moves the focus to the page once the reader has followed a link to another one. The frame stays
 * when the page changes, so the focus would stay on the link they followed in the sidebar, and a
 * keyboard or a screen reader would have the rest of the sidebar to pass before the new page. A
 * control that is not a link keeps the focus: the search and the language menu give it back to the
 * button that opened them. The page does not scroll for it, which is the router's to do.
 *
 * An address with a fragment names a part of the page, and the next Tab goes on from there: the
 * page's focus, new or kept from the move before, would take the reader back to its top. A router
 * may tell its new address before the browser has it (TanStack Router writes it in a microtask), so
 * the fragment is read in the microtask after that one.
 */
export const useFocusOnMove = (pathname: string): void => {
  const shown = useRef(pathname);
  useEffect(() => {
    if (shown.current === pathname) return undefined;
    shown.current = pathname;
    let stop: (() => void) | undefined;
    let isOver = false;
    queueMicrotask(() => {
      const main = document.querySelector<HTMLElement>("[role=main]");
      if (isOver || main === null) return;
      const focused = document.activeElement;
      const link = focused?.closest<HTMLElement>("a[href]") ?? undefined;
      const id = decoded(window.location.hash.replace(/^#/, ""));
      if (id !== "") {
        (focused === main ? main : link)?.blur();
        stop = goOnFromPart(main, id);
      } else if (link !== undefined) main.focus({ preventScroll: true });
    });
    return () => {
      isOver = true;
      stop?.();
    };
  }, [pathname]);
};
