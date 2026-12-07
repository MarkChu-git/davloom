// The formula engine, loaded only for a page that has a formula: Temml is half a megabyte of
// script, and a reader of any other page would pay to read it before the page could answer a tap.

type Engine = typeof import("temml").default;

let engine: Engine | undefined;

/** Whether a page's Markdown holds a formula between dollar signs, as `$x$` or `$$x$$`. */
export const hasMath = (markdown: string): boolean => /\${2}|\$[^\s$][^$\n]*\$/.test(markdown);

/**
 * Loads the engine. A route calls it before it renders a page that has a formula, on the server
 * and in the browser alike, so the page is drawn once, with the formula in it, as it is hydrated.
 */
export const loadMath = async (): Promise<void> => {
  engine ??= (await import("temml")).default;
};

/** Loads the engine when the Markdown needs it. */
export const loadMathFor = async (markdown: string): Promise<void> => {
  if (hasMath(markdown)) await loadMath();
};

/** The engine, or nothing before a route has loaded it. */
export const mathEngine = (): Engine | undefined => engine;
