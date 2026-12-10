import { createContext } from "react";
import type { DocsMermaid } from "./host";

/** The host's Mermaid, as `DocsMermaidProvider` gives it. */
export const MermaidContext = createContext<DocsMermaid | undefined>(undefined);

/**
 * Gives the Markdown of a page the host's Mermaid. Without it a `mermaid` fence is shown as code
 * and nothing of Mermaid is loaded, so a host that does not use it pays nothing.
 */
export const DocsMermaidProvider = MermaidContext.Provider;
