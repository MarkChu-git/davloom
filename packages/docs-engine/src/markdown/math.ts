// The formula engine, loaded only for a page that has a formula: KaTeX is a quarter of a megabyte
// of script, and a reader of any other page would pay to read it before the page could answer a tap.

type Engine = typeof import("katex").default;

let engine: Engine | undefined;

/** Whether a page's Markdown holds a formula: between dollar signs, `$x$` or `$$x$$`, or in a `math` fence. */
export const hasMath = (markdown: string): boolean =>
  /\${2}|\$[^\s$][^$\n]*\$|^ {0,3}(?:`{3,}|~{3,})[ \t]*math(?:[ \t]|$)/m.test(markdown);

/**
 * Loads the engine. A route calls it before it renders a page that has a formula, on the server
 * and on a visit that starts in the browser. A prerendered page that is hydrated does not call it.
 */
export const loadMath = async (): Promise<void> => {
  engine ??= (await import("katex")).default;
};

/** Loads the engine when the Markdown needs it. */
export const loadMathFor = async (markdown: string): Promise<void> => {
  if (hasMath(markdown)) await loadMath();
};

/** The engine, or nothing before a route has loaded it. */
export const mathEngine = (): Engine | undefined => engine;
