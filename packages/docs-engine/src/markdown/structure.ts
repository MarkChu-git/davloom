import type { ReactNode } from "react";
import { atxHeading, fenceAfter } from "./headings";

// The shapes inside a container, read from the Markdown the author wrote. Each is plain text that
// reads well on GitHub as it is: a list of links, a list of names, headings.

export interface CardItem {
  readonly title: string;
  readonly href?: string;
  /** Inline Markdown. */
  readonly description: string;
  /** What the card says when it is written as JSX (an MDX `Card`'s children), in place of `description`. */
  readonly content?: ReactNode;
}

/**
 * The cards of a list: `- [Title](href) — what it says`, with the text allowed to go on in the
 * lines below. An item with no link is a card that goes nowhere.
 */
export const parseCards = (body: string): CardItem[] => {
  const items: string[] = [];
  for (const line of body.split("\n")) {
    const start = /^[-*+]\s+(.*)$/.exec(line);
    if (start !== null) items.push(start[1] ?? "");
    else if (line.trim() !== "" && items.length > 0) items[items.length - 1] += ` ${line.trim()}`;
  }
  return items.map((text): CardItem => {
    const link = /^\[([^\]]+)\]\(([^)\s]+)\)\s*(?:[—–:-]+\s*)?(.*)$/.exec(text);
    return link === null
      ? { title: text.trim(), description: "" }
      : { title: link[1] ?? "", href: link[2], description: (link[3] ?? "").trim() };
  });
};

export interface FileNode {
  readonly name: string;
  readonly isFolder: boolean;
  readonly children: FileNode[];
}

/**
 * The tree a nested list names. A name that ends in `/`, or that has items under it, is a folder.
 * Code ticks and bold marks around a name are dropped.
 */
export const parseFiles = (body: string): FileNode[] => {
  const roots: FileNode[] = [];
  const stack: { indent: number; node: { children: FileNode[] } }[] = [
    { indent: -1, node: { children: roots } },
  ];
  for (const line of body.split("\n")) {
    const match = /^(\s*)[-*+]\s+(.+?)\s*$/.exec(line);
    if (match === null) continue;
    const indent = match[1]?.length ?? 0;
    const raw = (match[2] ?? "").replace(/[`*]/g, "");
    const node = {
      name: raw.replace(/\/$/, ""),
      isFolder: raw.endsWith("/"),
      children: [] as FileNode[],
    };
    while (stack.length > 1 && (stack.at(-1)?.indent ?? 0) >= indent) stack.pop();
    const parent = stack.at(-1)?.node;
    parent?.children.push(node);
    stack.push({ indent, node });
  }
  const mark = (nodes: FileNode[]): FileNode[] =>
    nodes.map((node) => ({
      ...node,
      isFolder: node.isFolder || node.children.length > 0,
      children: mark(node.children),
    }));
  return mark(roots);
};

/** The box-drawing marks and spaces before a name in a tree that `tree` prints. */
const TREE_MARKS = /^[\s│├└─]+/u;

/**
 * The tree that a `files` code block draws with box-drawing marks, as the `tree` command prints it:
 * a name sits under the nearest name above it that starts further left. A name that ends in `/`,
 * or that has names under it, is a folder; several names at the left edge are several roots.
 * Ported from `parseFileTree` in Fumadocs' `remark-mdx-files` (MIT, see THIRD_PARTY.md).
 */
export const parseFileTree = (code: string): FileNode[] => {
  interface Draft {
    readonly name: string;
    readonly children: Draft[];
  }
  // The last name that started at each column.
  const stack = new Map<number, Draft>();
  const roots: Draft[] = [];
  for (const line of code.split(/\r?\n/u)) {
    const lead = TREE_MARKS.exec(line)?.[0] ?? "";
    const name = line.slice(lead.length).trimEnd();
    // A line of a lone `/` names nothing.
    if (name === "" || name === "/") continue;
    // A child starts at a later column than its parent; a tab goes on to the next stop of four.
    let column = 0;
    // The marks are all single UTF-16 units, so each counts one column.
    for (const mark of lead.split(""))
      column = mark === "\t" ? column + 4 - (column % 4) : column + 1;
    let parent: Draft | undefined;
    for (let at = column - 1; at >= 0 && parent === undefined; at--) parent = stack.get(at);
    const node: Draft = { name, children: [] };
    stack.set(column, node);
    (parent?.children ?? roots).push(node);
  }
  const finish = (nodes: readonly Draft[]): FileNode[] =>
    nodes.map((node) => ({
      name: node.name.replace(/\/$/u, ""),
      isFolder: node.name.endsWith("/") || node.children.length > 0,
      children: finish(node.children),
    }));
  return finish(roots);
};

export interface Step {
  readonly title: string;
  /** The level of the step's heading, 1 for `#` to 6 for `######`. */
  readonly level: number;
  /** The Markdown under the heading, up to the next. */
  readonly markdown: string;
}

/** A part of the steps without the blank lines around it, but with the indent of its first line, which may make it code. */
const trimmed = (part: readonly string[]): string =>
  part
    .join("\n")
    .replace(/^(?:[ \t]*\n)+/u, "")
    .trimEnd();

/**
 * A step is a heading and what follows it; what comes before the first is text above the steps.
 * The steps are the headings of the highest level in the container, `###` as a rule but any of
 * `#` to `######`, as Fumadocs' steps take any heading; a smaller heading stays inside its step.
 * A line inside a fenced code block is code, never a heading, as the page's table of contents
 * (`headingsOf`) reads it.
 */
export const splitSteps = (markdown: string): { intro: string; steps: Step[] } => {
  const lines = markdown.split("\n");
  let fence: string | undefined;
  const headings = lines.map((line) => {
    const before = fence;
    fence = fenceAfter(line, fence);
    return before !== undefined || fence !== undefined ? undefined : atxHeading(line);
  });
  const level = Math.min(...headings.flatMap((heading) => (heading ? [heading.level] : [])));
  const steps: { title: string; lines: string[] }[] = [];
  const intro: string[] = [];
  for (const [index, line] of lines.entries()) {
    const heading = headings[index];
    if (heading !== undefined && heading.level === level) {
      steps.push({ title: heading.text, lines: [] });
    } else (steps.at(-1)?.lines ?? intro).push(line);
  }
  return {
    intro: trimmed(intro),
    steps: steps.map((step) => ({ title: step.title, level, markdown: trimmed(step.lines) })),
  };
};
