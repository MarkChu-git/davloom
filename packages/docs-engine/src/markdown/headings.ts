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
    .replace(/^-+|-+$/g, "");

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
    const match = /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(line);
    if (match === null) continue;
    const text = (match[2] ?? "").replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/`/g, "");
    const base = headingSlug(text) || "section";
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    headings.push({
      id: count === 0 ? base : `${base}-${count}`,
      text,
      level: match[1]?.length ?? 1,
      line: number,
    });
  }
  return headings;
};
