// What a host gives the engine for Mermaid diagrams, and the diagrams its build drew. A route
// imports this entry (`@davloom/docs-engine/mermaid`): it holds no Mermaid, no renderer and no
// picture until a page that has a diagram asks for them.

import type { MermaidSettings } from "./config";
import { hasMermaid } from "./detect";

/** The part of Mermaid's API the engine calls. */
export interface MermaidApi {
  initialize(config: Record<string, unknown>): void;
  render(id: string, text: string): Promise<{ svg: string }>;
}

/** What draws a diagram in the reader's browser when the build drew none. */
export interface MermaidRuntime {
  /** Loads Mermaid. */
  readonly load: () => Promise<MermaidApi>;
  /** The colors and the font the build draws in, so a diagram drawn here looks the same. */
  readonly settings: MermaidSettings;
}

/**
 * A host's Mermaid, as two modules it loads on demand. `docsMermaid()` of
 * `@davloom/docs-engine/build`, a Vite plugin, makes both: `diagrams` is a dynamic import of
 * `virtual:docs-engine/mermaid-diagrams` and `runtime` one of `virtual:docs-engine/mermaid-runtime`,
 * written in the host, whose bundler resolves them.
 */
export interface DocsMermaid {
  /** The SVG of each diagram the build drew, by the diagram's text. */
  readonly diagrams: () => Promise<{ readonly default: Readonly<Record<string, string>> }>;
  /** Mermaid and its settings, loaded only for a diagram the build did not draw. */
  readonly runtime: () => Promise<{ readonly default: MermaidRuntime }>;
}

const drawn = new Map<string, string>();

/**
 * Loads the diagrams the build drew, when the Markdown has one. A route calls it before it renders
 * a page, on the server, where the page is prerendered with them, and before a page the reader
 * opens in the browser. `host` gives the host's Mermaid, and is called only for a page that has a
 * diagram. When the diagrams cannot be loaded, the page draws them in the reader's browser.
 */
export const loadMermaidFor = async (
  markdown: string,
  host: () => Promise<DocsMermaid>,
): Promise<void> => {
  if (!hasMermaid(markdown)) return;
  try {
    const { default: diagrams } = await (await host()).diagrams();
    for (const [source, svg] of Object.entries(diagrams)) drawn.set(source, svg);
  } catch {
    // Without them every diagram of the page is drawn in the reader's browser.
  }
};

/** The SVG the build drew for a diagram's text, once a route has loaded them. */
export const drawnDiagram = (source: string): string | undefined => drawn.get(source);

/** Keeps the SVG of a diagram for the next time a page shows it. */
export const rememberDiagram = (source: string, svg: string): void => {
  drawn.set(source, svg);
};

/** Forgets every diagram: for tests. */
export const forgetDiagrams = (): void => {
  drawn.clear();
};
