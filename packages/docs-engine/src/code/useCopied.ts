import { useEffect, useState } from "react";

/** How long "Copied" stays on a button. */
export const COPIED_MS = 2000;

/**
 * Copying to the clipboard, and whether it just worked, for `COPIED_MS`. A browser that refuses the
 * clipboard leaves the state as it was. `text` may be a function, for a text that takes work to
 * make: it is then made on the press, not on every render.
 */
export const useCopied = (text: string | (() => string)): [boolean, () => void] => {
  const [isCopied, setIsCopied] = useState(false);
  useEffect(() => {
    if (!isCopied) return undefined;
    const timer = setTimeout(() => setIsCopied(false), COPIED_MS);
    return () => clearTimeout(timer);
  }, [isCopied]);
  const copy = () => {
    // A page served over plain HTTP, other than from localhost, has no clipboard to write to.
    if (typeof navigator.clipboard?.writeText !== "function") return;
    // A text that cannot be made leaves the button as it was, with nothing copied.
    let made: string;
    try {
      made = typeof text === "function" ? text() : text;
    } catch {
      return;
    }
    navigator.clipboard.writeText(made).then(
      () => setIsCopied(true),
      () => undefined,
    );
  };
  return [isCopied, copy];
};
