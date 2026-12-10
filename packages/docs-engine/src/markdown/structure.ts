import type { ReactNode } from "react";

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

export interface Step {
  readonly title: string;
  /** The Markdown under the heading, up to the next. */
  readonly markdown: string;
}

/** A step is a `###` heading and what follows it; what comes before the first is text above the steps. */
export const splitSteps = (markdown: string): { intro: string; steps: Step[] } => {
  const steps: { title: string; lines: string[] }[] = [];
  const intro: string[] = [];
  for (const line of markdown.split("\n")) {
    const heading = /^###\s+(.+?)\s*#*\s*$/.exec(line);
    if (heading !== null) steps.push({ title: heading[1] ?? "", lines: [] });
    else (steps.at(-1)?.lines ?? intro).push(line);
  }
  return {
    intro: intro.join("\n").trim(),
    steps: steps.map((step) => ({ title: step.title, markdown: step.lines.join("\n").trim() })),
  };
};
