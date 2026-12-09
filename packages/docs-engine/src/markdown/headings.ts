/** A heading in a Markdown file, with the anchor the renderer gives it. */
export interface DocHeading {
  readonly id: string;
  readonly text: string;
  readonly level: number;
  /** Where the heading's line is in the file, counted from 0. */
  readonly line: number;
}

/**
 * The anchor of a heading's text, as the Markdown renderer writes it: lower case, runs of anything
 * but a-z and 0-9 turned into one hyphen. A heading with no such letters, a Chinese one for
 * instance, has none left; `headingsOf` names it "section". A test renders every page and checks
 * that these anchors are the ones in the page.
 */
export const headingSlug = (text: string): string =>
  text
    .trim()
    .toLowerCase()
    .replace(/['"]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-/, "")
    .replace(/-$/, "");

/** `[text](url)` turned into `text`, scanning once from left to right. */
const withoutLinks = (text: string): string => {
  let out = "";
  let at = 0;
  let close = -1;
  let paren = -1;
  while (at < text.length) {
    const open = text.indexOf("[", at);
    if (open === -1) break;
    if (close < open) close = text.indexOf("]", open + 1);
    if (close === -1) break;
    if (text[close + 1] !== "(") {
      out += text.slice(at, open + 1);
      at = open + 1;
      continue;
    }
    if (paren < close) paren = text.indexOf(")", close + 2);
    if (paren === -1) break;
    out += text.slice(at, open) + text.slice(open + 1, close);
    at = paren + 1;
  }
  return out + text.slice(at);
};

/**
 * The level and text of an ATX heading line (`## Title ##`), or undefined for any other line.
 * Done by hand, not with one regular expression, so a long line of `#` or spaces costs a single pass.
 */
export const atxHeading = (line: string): { level: number; text: string } | undefined => {
  let level = 0;
  while (level < line.length && line[level] === "#") level++;
  if (level < 1 || level > 6 || !/\s/.test(line[level] ?? "")) return undefined;
  const rest = line.slice(level);
  const body = rest.trimStart();
  let end = body.trimEnd().length;
  while (end > 0 && body[end - 1] === "#") end--;
  const closed = body.slice(0, end).trimEnd();
  // A line holding nothing but `#` or spaces still counts, as the regular expression it replaces
  // counted it: the text is its first `#`, or, when only blanks follow the `#`s, the last one of
  // them that is no line break and is not the first (the first is the space the heading needs).
  let blank = rest.length - 1;
  while (blank > 0 && /[\n\r\u2028\u2029]/.test(rest[blank] ?? "")) blank--;
  const text = closed || (body === "" ? (blank > 0 ? (rest[blank] ?? "") : "") : body.slice(0, 1));
  return text === "" || /[\r\u2028\u2029]/.test(text) ? undefined : { level, text };
};

/** The headings of a Markdown file, outside code fences, with a number added to a repeated anchor. */
export const headingsOf = (markdown: string): DocHeading[] => {
  const seen = new Map<string, number>();
  const headings: DocHeading[] = [];
  let fence: string | undefined;
  for (const [number, line] of markdown.split("\n").entries()) {
    const opening = /^\s{0,3}(`{3,}|~{3,})/.exec(line)?.[1];
    if (opening !== undefined) {
      if (fence === undefined) fence = opening;
      else if (opening.startsWith(fence)) fence = undefined;
      continue;
    }
    if (fence !== undefined) continue;
    const heading = atxHeading(line);
    if (heading === undefined) continue;
    const text = withoutLinks(heading.text).replace(/`/g, "");
    const base = headingSlug(text) || "section";
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    headings.push({
      id: count === 0 ? base : `${base}-${count}`,
      text,
      level: heading.level,
      line: number,
    });
  }
  return headings;
};
