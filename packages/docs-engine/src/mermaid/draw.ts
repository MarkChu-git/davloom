// Drawing a diagram in a browser with Mermaid: once in the light palette and once in the dark one,
// each cleaned by sanitizeSvg, then made one picture by mergeSchemes. The build does the same in a
// headless browser (node/mermaid.ts); this is the reader's browser, for a diagram the build did not
// draw.

import { mermaidConfig, type MermaidSettings } from "./config";
import type { MermaidApi } from "./host";
import { mergeSchemes } from "./merge";
import { sanitizeSvg } from "./sanitize";
import { diagramKey } from "./source";

/** A drawn diagram: one SVG for both modes, or, when the two drawings differ, one for each mode. */
export type Drawing =
  | { readonly svg: string }
  | { readonly svg?: undefined; readonly light: string; readonly dark: string };

/**
 * The XML of the SVG Mermaid wrote, as the browser reads it, in an inert document of its own: the
 * page's document never holds it before sanitizeSvg has cleaned it.
 */
const asXml = (svg: string): string => {
  const root = new DOMParser().parseFromString(svg, "text/html").body.firstElementChild;
  if (root === null) throw new Error("Mermaid drew nothing");
  return new XMLSerializer().serializeToString(root);
};

/** The diagram in one palette, sanitized. */
const drawIn = async (
  mermaid: MermaidApi,
  source: string,
  settings: MermaidSettings,
  mode: "light" | "dark",
): Promise<string> => {
  const key = diagramKey(source);
  mermaid.initialize(mermaidConfig(settings, mode, key));
  const { svg } = await mermaid.render(key, source);
  return sanitizeSvg(asXml(svg));
};

// Mermaid keeps one configuration for the whole page, so two diagrams drawn at once would take
// each other's colors: they are drawn one after the other.
let queue: Promise<unknown> = Promise.resolve();

/** Draws a diagram in both palettes. Rejects with Mermaid's error when the text has a mistake. */
export const drawDiagram = (
  mermaid: MermaidApi,
  source: string,
  settings: MermaidSettings,
): Promise<Drawing> => {
  const draw = async (): Promise<Drawing> => {
    const light = await drawIn(mermaid, source, settings, "light");
    const dark = await drawIn(mermaid, source, settings, "dark");
    try {
      return { svg: mergeSchemes(light, dark) };
    } catch {
      // MergeError: the drawings differ in more than their colors, so each mode shows its own.
      return { light, dark };
    }
  };
  const next = queue.then(draw);
  queue = next.catch(() => undefined);
  return next;
};
