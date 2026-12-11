import { atxHeading, fenceAfter } from "./headings";

// Steps written as headings, as Fumadocs' Remark Steps reads them (`remark-steps.ts` and
// `shared/steps.ts` in fumadocs-core): a heading that ends with `[step]`, or that starts with a
// number and a dot, is a step. The steps one after another at one level make a list of steps, which
// ends at a heading above their level or at one of their level that is no step; a step holds what
// follows its heading, deeper steps included, which make a list of their own inside it.

const STEP_TAG = "[step]";
const NUMBERED = /^(\d+)\.\s(.*)$/;

/** The title of a heading that is a step, without its number or its tag; nothing for another heading. */
export const stepTitle = (text: string): string | undefined => {
  const numbered = NUMBERED.exec(text);
  if (numbered !== null) return numbered[2];
  // A tag after a backslash is text: `\[step]`.
  let at = text.indexOf(STEP_TAG);
  while (at > 0 && text[at - 1] === "\\") at = text.indexOf(STEP_TAG, at + 1);
  if (at === -1) return undefined;
  return `${text.slice(0, at).trimEnd()}${text.slice(at + STEP_TAG.length)}`.trim();
};

/**
 * A step's title as a heading that is no step: a title that would read as one again, such as the
 * `2. Notes` of `1. 2. Notes`, keeps its number or tag as text, escaped as Markdown escapes them.
 */
const plainTitle = (title: string): string =>
  title.replace(/^(\d+)\.(?=\s)/, "$1\\.").replaceAll(STEP_TAG, "\\[step]");

/**
 * The Markdown with each list of step headings written as a `:::steps` container instead, the
 * engine's own way to write steps, with the number or the tag taken off each heading. Markdown with
 * no step heading comes back as it was.
 */
export const stepHeadings = (markdown: string): string => {
  const lines = markdown.split("\n");
  let fence: string | undefined;
  const headings = lines.map((line) => {
    const before = fence;
    fence = fenceAfter(line, fence);
    if (before !== undefined || fence !== undefined) return undefined;
    const heading = atxHeading(line);
    return heading === undefined ? undefined : { ...heading, title: stepTitle(heading.text) };
  });
  if (!headings.some((heading) => heading?.title !== undefined)) return markdown;

  const out: string[] = [];
  /** Writes the lines from `from` up to `to`, each list of steps among them as a container. */
  const write = (from: number, to: number): void => {
    let index = from;
    while (index < to) {
      const heading = headings[index];
      if (heading?.title === undefined) {
        out.push(lines[index] ?? "");
        index++;
        continue;
      }
      const { level } = heading;
      let end = index + 1;
      for (; end < to; end++) {
        const other = headings[end];
        if (
          other !== undefined &&
          (other.level < level || (other.level === level && other.title === undefined))
        ) {
          break;
        }
      }
      out.push("", ":::steps", "");
      let step = index;
      while (step < end) {
        out.push(`${"#".repeat(level)} ${plainTitle(headings[step]?.title ?? "")}`);
        let next = step + 1;
        while (next < end && headings[next]?.level !== level) next++;
        write(step + 1, next);
        step = next;
      }
      out.push("", ":::", "");
      index = end;
    }
  };
  write(0, lines.length);
  return out.join("\n");
};
