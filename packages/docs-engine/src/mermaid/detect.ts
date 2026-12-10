// Whether a page has a Mermaid diagram, alone in its module: a route's loader asks it for every
// page, so it is in the first script of every page, and nothing else of the diagrams is.

/** The language of a fence that holds a Mermaid diagram. */
export const MERMAID_LANGUAGE = "mermaid";

/** Whether a line opens a fence of `mermaid`: up to three spaces, three or more marks, the language. */
const opensMermaidFence = (line: string): boolean => {
  let at = 0;
  while (at < 3 && line[at] === " ") at++;
  const mark = line[at];
  if (mark !== "`" && mark !== "~") return false;
  const start = at;
  while (line[at] === mark) at++;
  if (at - start < 3) return false;
  while (line[at] === " " || line[at] === "\t") at++;
  if (!line.startsWith(MERMAID_LANGUAGE, at)) return false;
  const after = line[at + MERMAID_LANGUAGE.length];
  return after === undefined || after === " " || after === "\t" || after === "\r";
};

/**
 * Whether a page's Markdown holds a Mermaid diagram: a fence whose language is `mermaid`, wherever
 * it is, in a tab, a step or an example too. One pass over the lines, no regular expression.
 */
export const hasMermaid = (markdown: string): boolean => {
  let from = 0;
  while (from <= markdown.length) {
    const end = markdown.indexOf("\n", from);
    const stop = end === -1 ? markdown.length : end;
    if (opensMermaidFence(markdown.slice(from, stop))) return true;
    from = stop + 1;
  }
  return false;
};
