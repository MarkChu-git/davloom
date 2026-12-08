import { useCallback, useSyncExternalStore } from "react";

// The tab a reader chose in each group of tabs, kept in the browser so that the next page with the
// same group opens on it, as Fumadocs' tabs do with their `groupId`. A group is a name the page
// gives (`group=os`) or, with none, the tab names together. The prerendered page and the first
// render in the browser show the first tab, since neither knows the choice.

const PREFIX = "davloom.tabs.";
const listeners = new Set<() => void>();
const memory = new Map<string, string>();

const read = (group: string): string | null => {
  try {
    // A browser that reads but cannot write (a full quota, some private windows) has the choice only in `memory`.
    return localStorage.getItem(PREFIX + group) ?? memory.get(group) ?? null;
  } catch {
    // Storage is off (a blocked frame): the choice then lasts as long as the page.
    return memory.get(group) ?? null;
  }
};

const write = (group: string, value: string): void => {
  try {
    localStorage.setItem(PREFIX + group, value);
    memory.delete(group);
  } catch {
    memory.set(group, value);
  }
  for (const listener of listeners) listener();
};

const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key?.startsWith(PREFIX) === true) listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
};

/** The selected one of `values` in a group, and how to select another. Unknown choices fall back to the first. */
export const useTabChoice = (
  group: string,
  values: readonly string[],
): [selected: string, select: (value: string) => void] => {
  const stored = useSyncExternalStore(
    subscribe,
    () => read(group),
    () => null,
  );
  const select = useCallback((value: string) => write(group, value), [group]);
  const selected = stored !== null && values.includes(stored) ? stored : (values[0] ?? "");
  return [selected, select];
};
