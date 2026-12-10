import type { DocsMermaid } from "@davloom/docs-engine/mermaid";

/**
 * The site's Mermaid: the diagrams the build drew (vite.config.ts), and Mermaid itself for one it
 * did not. Each is a chunk of its own that only a page with a diagram loads.
 */
export const siteMermaid: DocsMermaid = {
  diagrams: () => import("virtual:docs-engine/mermaid-diagrams"),
  runtime: () => import("virtual:docs-engine/mermaid-runtime"),
};

/** The site's Mermaid, for a route's loader. */
export const mermaidHost = async (): Promise<DocsMermaid> => siteMermaid;
