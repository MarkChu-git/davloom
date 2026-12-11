import { atxHeading, fenceAfter } from "./headings";
import { matchDirective } from "./prepare";

// Steps written as headings, as Fumadocs' Remark Steps reads them (`remark-steps.ts` and
// `shared/steps.ts` in fumadocs-core): a heading that ends with `[step]`, or that starts with a
// number and a dot, is a step. The steps one after another at one level make a list of steps, which
// ends at a heading above their level or at one of their level that is no step; a step holds what
// follows its heading, deeper steps included, which make a list of their own inside it. A list in a
// container (`:::tab`, a callout) also ends where the container does, and a heading in a container
// inside a step belongs to that container, not to the list around it.

const STEP_TAG = "[step]";
const CONTAINER_CLOSE = /^:{3,}[ \t]*$/;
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
  let fenceStart = -1;
  /** The containers open around each line, each named by its opening line; -1 for none. */
  const open: number[] = [-1];
  /** For a container's closing line, the opening line of the container it closes. */
  const closes: (number | undefined)[] = [];
  const boxes: number[] = [];
  const headings = lines.map((line, index) => {
    const before = fence;
    fence = fenceAfter(line, fence);
    if (before === undefined && fence !== undefined) fenceStart = index;
    boxes.push(open.at(-1) ?? -1);
    if (before !== undefined || fence !== undefined) return undefined;
    if (matchDirective(line) !== undefined) open.push(index);
    // A closing line with no container open closes nothing, and still ends a list of steps, as it
    // would close the list's own container.
    else if (CONTAINER_CLOSE.test(line)) closes[index] = open.length > 1 ? open.pop() : -1;
    const heading = atxHeading(line);
    return heading === undefined ? undefined : { ...heading, title: stepTitle(heading.text) };
  });
  if (!headings.some((heading) => heading?.title !== undefined)) return markdown;
  // A container or a code block that is never closed would take the closing line of a list of steps
  // as its own, so a list ends before it opens.
  const unclosed = new Set(open.slice(1));
  if (fence !== undefined) unclosed.add(fenceStart);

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
      const box = boxes[index];
      /** The heading of a line in the list's own container, not in one inside it. */
      const own = (line: number) => (boxes[line] === box ? headings[line] : undefined);
      let end = index + 1;
      for (; end < to; end++) {
        const other = own(end);
        if (
          closes[end] === box ||
          unclosed.has(end) ||
          (other !== undefined &&
            (other.level < level || (other.level === level && other.title === undefined)))
        ) {
          break;
        }
      }
      out.push("", ":::steps", "");
      let step = index;
      while (step < end) {
        out.push(`${"#".repeat(level)} ${plainTitle(headings[step]?.title ?? "")}`);
        let next = step + 1;
        while (next < end && own(next)?.level !== level) next++;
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
