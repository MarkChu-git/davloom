// A stand-in for `virtual:docs-engine/mermaid-runtime` in the unit tests: the engine's default
// settings, and a Mermaid that is never loaded, as when the reader's browser cannot fetch it.

import { DEFAULT_SETTINGS } from "../../packages/docs-engine/src/mermaid/config";

export default {
  load: () => Promise.reject(new Error("Mermaid is not loaded in the unit tests")),
  settings: DEFAULT_SETTINGS,
};
