import { useEffect, useRef } from "react";
import { decoded } from "./useSettledFragment";

/** The elements that have the focus from `goOnFrom` and take none by themselves. */
const parts = new WeakSet<Element>();

/**
 * Puts the focus on an element that itself takes none, such as a heading, until it moves on: the
 * next Tab goes on from there, and a screen reader says where the reader is. It stays there and is
 * not let go at once, because WebKit then starts at the top of the page. The page is already
 * scrolled to the element, so it has no outline, as Astryx's main region has none.
 */
const goOnFrom = (element: HTMLElement): void => {
  if (element.tabIndex >= 0) {
    element.focus({ preventScroll: true });
    return;
  }
  const hadIndex = element.hasAttribute("tabindex");
  // The one part of the outline that hides it, so that a color or a width of its own stays.
  const outline = element.style.getPropertyValue("outline-style");
  const priority = element.style.getPropertyPriority("outline-style");
  const leave = () => {
    // Going to another window leaves the element the page's focused one, to come back to.
    if (document.activeElement === element) return;
    element.removeEventListener("blur", leave);
    if (!hadIndex) element.removeAttribute("tabindex");
    element.style.setProperty("outline-style", outline, priority);
    parts.delete(element);
    if (element.getAttribute("style") === "") element.removeAttribute("style");
  };
  if (!hadIndex) element.setAttribute("tabindex", "-1");
  element.style.setProperty("outline-style", "none");
  parts.add(element);
  element.addEventListener("blur", leave);
  element.focus({ preventScroll: true });
  // A part that is not shown, such as one in a closed accordion, does not take the focus.
  leave();
};

/** The id the browser's address names, or an empty one. */
const fragment = (): string => decoded(window.location.hash.replace(/^#/, ""));

/**
 * Goes on from the part of the page with this id, now and when the page that has it is drawn: the
 * address changes first, and the page before may have a part of the same name. A reader who has
 * put the focus somewhere meanwhile keeps it there, and one who has pressed a key or clicked has
 * gone on without the part. Answers the function that stops waiting.
 */
const goOnFromPart = (main: HTMLElement, id: string): (() => void) => {
  let last: HTMLElement | null = null;
  const look = () => {
    const part = document.getElementById(id);
    if (part === last || part === null || document.activeElement !== document.body) return;
    // The reader has gone to another part of the page since.
    if (fragment() !== id) return;
    last = part;
    goOnFrom(part);
  };
  const observer = new MutationObserver(look);
  const stop = () => {
    observer.disconnect();
    document.removeEventListener("pointerdown", stop, true);
    document.removeEventListener("keydown", onKey, true);
  };
  // A key held down since the move, such as the Enter that followed the link, is no new one.
  const onKey = (event: KeyboardEvent) => {
    if (!event.repeat) stop();
  };
  observer.observe(main, { childList: true, subtree: true });
  document.addEventListener("pointerdown", stop, true);
  document.addEventListener("keydown", onKey, true);
  look();
  return stop;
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
      if (!(focused instanceof HTMLElement)) return;
      const id = fragment();
      // A followed link, or what a move before this one gave the focus: the page or a part of it.
      const isMoving =
        focused === main || focused.closest("a[href]") !== null || parts.has(focused);
      if (id !== "") {
        if (isMoving) focused.blur();
        stop = goOnFromPart(main, id);
      } else if (isMoving) main.focus({ preventScroll: true });
    });
    return () => {
      isOver = true;
      stop?.();
    };
  }, [pathname]);
};
