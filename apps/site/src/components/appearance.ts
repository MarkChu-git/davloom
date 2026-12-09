import { createAppearance } from "@davloom/docs-engine/chrome";

/** The key the Dashboard uses too, so a choice made on one carries to the other on the same host. */
export const APPEARANCE_STORAGE_KEY = "davloom-appearance";

/** The site's color mode: the engine's store, kept under the key above. */
export const appearance = createAppearance(APPEARANCE_STORAGE_KEY);

/** The inline script of every page's <head>; see `createAppearance`. */
export const APPEARANCE_SCRIPT = appearance.script;

/** The mode in use. The prerender has no storage, so it renders "system" and the stored mode follows. */
export const useAppearanceMode = appearance.useMode;

export const setAppearanceMode = appearance.setMode;
