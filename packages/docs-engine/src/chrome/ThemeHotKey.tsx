import { changeMode } from "./changeMode";
import { useDocsChrome, type AppearanceMode } from "./host";
import { matchesHotKey, useHotKey, type DocsHotKey } from "./hotkey";

/** The mode the page shows: the chosen one, or the device's while none is chosen. */
const shownMode = (mode: AppearanceMode): "light" | "dark" =>
  mode !== "system"
    ? mode
    : window.matchMedia("(prefers-color-scheme: dark)").matches
      ? "dark"
      : "light";

/** Flips light and dark when the reader presses the hot key. */
export const ThemeHotKey = ({
  hotKey,
  transition,
}: {
  hotKey: DocsHotKey;
  transition: boolean;
}) => {
  const { appearance } = useDocsChrome();
  useHotKey((event) => {
    if (!matchesHotKey(hotKey, event)) return;
    event.preventDefault();
    changeMode(
      appearance,
      shownMode(appearance.getMode()) === "dark" ? "light" : "dark",
      transition,
    );
  }, true);
  return null;
};
