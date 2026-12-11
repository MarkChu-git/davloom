import { useEffect, useEffectEvent } from "react";

// A key that does something anywhere on the page, as Fumadocs' `useHotKey`
// (`fumadocs-ui/utils/hotkey`, MIT) listens for one: a key another handler took, or one that is
// part of composing a character (an input method), is left alone.

/** What starts a shortcut: one key with no modifier (`"d"`), or a function of the key event. */
export type DocsHotKey = string | ((event: KeyboardEvent) => boolean);

/** Whether the reader is typing, in a field or in a dialog, where a plain key is theirs. */
export const isTypingTarget = (target: EventTarget | null): boolean => {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  if (["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)) return true;
  return target.closest('[role="dialog"]') !== null;
};

/** Whether a key event starts the shortcut: a key name matches with no Ctrl, ⌘ or Alt held. */
export const matchesHotKey = (hotKey: DocsHotKey, event: KeyboardEvent): boolean =>
  typeof hotKey === "string"
    ? !event.metaKey &&
      !event.ctrlKey &&
      !event.altKey &&
      event.key.toLowerCase() === hotKey.toLowerCase()
    : hotKey(event);

/** Calls `onKey` for each key pressed on the page while `enabled`, unless the reader is typing. */
export const useHotKey = (onKey: (event: KeyboardEvent) => void, enabled: boolean): void => {
  const listener = useEffectEvent((event: KeyboardEvent) => {
    if (event.defaultPrevented || event.isComposing || isTypingTarget(event.target)) return;
    onKey(event);
  });
  useEffect(() => {
    if (!enabled) return undefined;
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, [enabled]);
};
