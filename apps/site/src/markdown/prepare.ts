// What a documentation page may hold beyond plain Markdown, found before the Markdown renderer sees
// the text. Everything here is pure: a function from the source of a page to the Markdown the
// renderer takes, with each richer block replaced by a small fence that the renderer's code slot
// recognizes, and the table of those blocks. The syntax is written so that a file read on GitHub
// still reads well: fences, GitHub's own `> [!NOTE]` alerts, and `:::name` containers, which show
// there as plain lines.

import { headingsOf } from "../content/nav";

/** The language of the fence that stands where a block was; its body is the block's number. */
export const SLOT_LANGUAGE = "davloomslot";

/** What ends the address of an image that is inside a link, so the renderer does not zoom it. */
export const LINKED_IMAGE = "#davloom-linked";

/** An image inside a link, `[![alt](src)](href)`, gets `LINKED_IMAGE` after its address. */
const markLinkedImages = (line: string): string =>
  line.replace(
    /\[!\[([^\]]*)\]\(([^)\s#]+)((?:\s+"[^"]*")?)\)\]\(/g,
    (_all, alt: string, src: string, title: string) =>
      `[![${alt}](${src}${LINKED_IMAGE}${title})](`,
  );

/** A fenced code block, with what its info string asked for. */
export interface CodeSpec {
  readonly lang: string;
  readonly code: string;
  readonly title?: string;
  /** The name of the tab the block is in, when consecutive blocks name one each. */
  readonly tab?: string;
  /** 1-based lines to mark, from `{1,3-5}` and from `[!code highlight]` comments. */
  readonly lines: readonly number[];
  readonly lineNumbers: boolean;
  readonly diff: boolean;
  readonly wrap: boolean;
}

export type Block =
  | { readonly kind: "code"; readonly spec: CodeSpec }
  | { readonly kind: "codegroup"; readonly items: readonly CodeSpec[] }
  /** A Markdown fence marked `example`: shown as what it renders to and as the Markdown itself. */
  | { readonly kind: "example"; readonly code: string }
  /** A `math` fence: a formula as a block, written the way Fumadocs writes one. */
  | { readonly kind: "math"; readonly code: string }
  | {
      readonly kind: "directive";
      readonly name: string;
      readonly attrs: Readonly<Record<string, string>>;
      /** The Markdown between the container's opening and closing lines. */
      readonly body: string;
    };

export interface Prepared {
  /** The page's Markdown with every block replaced by a slot fence. */
  readonly markdown: string;
  readonly blocks: readonly Block[];
}

/** The info string of a Markdown fence that is an example: `md example`, also `markdown example`. */
const EXAMPLE_INFO = /^(?:md|markdown)[ \t]+(?:\S+[ \t]+)*example(?:[ \t]|$)/;

const FENCE_OPEN = /^( {0,3})(`{3,}|~{3,})[ \t]*(.*)$/;
const DIRECTIVE_OPEN = /^:{3,}[ \t]*([a-z][a-z0-9-]*)[ \t]*(?:\{([^}]*)\})?[ \t]*$/;
const DIRECTIVE_CLOSE = /^:{3,}[ \t]*$/;
const ALERT_OPEN = /^>[ \t]*\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\][ \t]*(.*)$/i;

/** The container a GitHub alert becomes: the five kinds GitHub has, in the names this site uses. */
const ALERT_NAMES: Readonly<Record<string, string>> = {
  note: "note",
  tip: "tip",
  important: "important",
  warning: "warning",
  caution: "danger",
};

/** The pairs of a `{…}` list: `title="A b"`, `group=os`, and a bare word as a flag. */
export const parseAttributes = (text: string | undefined): Record<string, string> => {
  const attrs: Record<string, string> = {};
  for (const match of (text ?? "").matchAll(/([\w-]+)(?:=(?:"([^"]*)"|'([^']*)'|(\S+)))?/g)) {
    attrs[match[1] ?? ""] = match[2] ?? match[3] ?? match[4] ?? "true";
  }
  return attrs;
};

/** The numbers a `1,3-5` list names. A range may run backwards, and an entry that is none is dropped. */
const parseLineList = (text: string): number[] => {
  const lines: number[] = [];
  for (const part of text.split(",")) {
    const [from, to] = part.split("-").map((value) => Number.parseInt(value.trim(), 10));
    if (from === undefined || Number.isNaN(from)) continue;
    const other = to === undefined || Number.isNaN(to) ? from : to;
    for (let line = Math.min(from, other); line <= Math.max(from, other); line++) lines.push(line);
  }
  return lines;
};

// A comment that ends a line and says what to do with it: `// [!code highlight]`, `# [!code ++]`,
// `/* [!code --] */`, `<!-- [!code focus] -->`.
const MARKER =
  /[ \t]*(?:\/\/|#|--|\/\*|<!--)[ \t]*\[!code[ \t]+(highlight|focus|\+\+|--)\][ \t]*(?:\*\/|-->)?[ \t]*$/;

const sign = (kind: string | undefined) => (kind === "++" ? "+" : kind === "--" ? "-" : " ");

/**
 * The code without its marker comments, the lines they marked, and whether it became a diff. A
 * line marked `++` or `--` is a line added or removed, so the block is drawn as a diff, in which
 * every line starts with `+`, `-` or a space. `focus` is drawn as a highlight.
 */
export const readMarkers = (code: string): { code: string; lines: number[]; diff: boolean } => {
  const lines: number[] = [];
  const kinds: string[] = [];
  const stripped = code.split("\n").map((line, index) => {
    const match = MARKER.exec(line);
    kinds.push(match?.[1] ?? "");
    if (match === null) return line;
    if (match[1] === "highlight" || match[1] === "focus") lines.push(index + 1);
    return line.slice(0, match.index);
  });
  if (!kinds.some((kind) => kind === "++" || kind === "--")) {
    return { code: stripped.join("\n"), lines, diff: false };
  }
  return {
    code: stripped.map((line, index) => `${sign(kinds[index])}${line}`).join("\n"),
    lines: [],
    diff: true,
  };
};

/** What the line after the opening backticks says: the language, then words and `key="value"`. */
export const parseInfo = (info: string): Omit<CodeSpec, "code"> => {
  let lang = "";
  let title: string | undefined;
  let tab: string | undefined;
  let lines: number[] = [];
  let lineNumbers = false;
  let diff = false;
  let wrap = false;
  let isFirst = true;
  const words = /([\w-]+)="([^"]*)"|([\w-]+)='([^']*)'|\{([\d,\s-]*)\}|(\S+)/g;
  for (const match of info.matchAll(words)) {
    const key = match[1] ?? match[3];
    const value = match[2] ?? match[4];
    if (key !== undefined) {
      if (key === "title") title = value;
      else if (key === "tab") tab = value;
    } else if (match[5] !== undefined) {
      lines = [...lines, ...parseLineList(match[5])];
    } else {
      const word = match[6] ?? "";
      if (isFirst) lang = word;
      else if (word === "showLineNumbers" || word === "lineNumbers") lineNumbers = true;
      else if (word === "diff") diff = true;
      else if (word === "wrap") wrap = true;
    }
    isFirst = false;
  }
  return { lang, title, tab, lines, lineNumbers, diff, wrap };
};

/** The managers an `npm` fence is shown in, as Fumadocs' remark-npm shows it. */
export const PACKAGE_MANAGERS = ["npm", "pnpm", "yarn", "bun"] as const;
type PackageManager = (typeof PACKAGE_MANAGERS)[number];

/** One line of an `npm` fence in another manager. A line that is not an npm command stays. */
export const convertCommand = (line: string, to: PackageManager): string => {
  const words = line.trim().split(/\s+/);
  const [tool, verb, ...rest] = words;
  if (to === "npm") return line;
  if (tool === "npx") {
    return [{ pnpm: "pnpm dlx", yarn: "yarn dlx", bun: "bunx" }[to], ...words.slice(1)].join(" ");
  }
  if (tool !== "npm" || verb === undefined) return line;
  if (verb === "install" || verb === "i" || verb === "add") {
    const flags = rest.map((word) => (to === "bun" && word === "-D" ? "-d" : word));
    return rest.length === 0 ? `${to} install` : `${to} add ${flags.join(" ")}`;
  }
  if (verb === "uninstall" || verb === "remove" || verb === "rm") {
    return `${to} remove ${rest.join(" ")}`.trim();
  }
  return [to, verb, ...rest].join(" ");
};

const isBlank = (line: string) => line.trim() === "";

/** The index of the line that closes the fence opened at `start`, or the end of the text. */
const fenceEnd = (lines: readonly string[], start: number, marks: string): number => {
  const mark = marks.startsWith("`") ? "`" : "~";
  const closing = new RegExp(`^ {0,3}${mark}{${marks.length},}[ \\t]*$`);
  for (let index = start + 1; index < lines.length; index++) {
    if (closing.test(lines[index] ?? "")) return index;
  }
  return lines.length;
};

/**
 * The index of the line that closes the container opened at `start`, or -1. Containers may nest
 * with the same number of colons: a bare line of colons closes the innermost one open. A line in
 * a code fence is never an opening or a closing.
 */
const directiveEnd = (lines: readonly string[], start: number): number => {
  let depth = 0;
  for (let index = start; index < lines.length; index++) {
    const line = lines[index] ?? "";
    const fence = FENCE_OPEN.exec(line);
    if (fence !== null) {
      index = fenceEnd(lines, index, fence[2] ?? "```");
    } else if (DIRECTIVE_OPEN.test(line)) {
      depth++;
    } else if (DIRECTIVE_CLOSE.test(line) && --depth === 0) {
      return index;
    }
  }
  return -1;
};

/** The body of a fence with the indent of its opening line taken off each line that has it. */
const dedent = (lines: readonly string[], indent: number): string =>
  lines
    .map((line) => line.slice(Math.min(indent, line.length - line.trimStart().length)))
    .join("\n");

/**
 * What marks the end of a heading's text and holds its anchor, between two of these: invisible, so
 * a heading that keeps it by mistake still reads the same.
 */
export const ANCHOR_MARK = "\u2063";

/**
 * Writes the anchor `headingsOf` gives each heading at the end of its line. The renderer numbers the
 * headings of each of its instances on its own, and a step, a tab or a callout is an instance of
 * its own, so two of them that need the same anchor, as every Chinese heading does, would share it
 * and later headings would drift off the numbers the table of contents and the links hold.
 */
const anchored = (source: string): string => {
  const lines = source.split("\n");
  for (const heading of headingsOf(source)) {
    const line = lines[heading.line] ?? "";
    if (line.includes(ANCHOR_MARK)) continue;
    lines[heading.line] = line.replace(
      /(?:\s+#+)?\s*$/,
      ` ${ANCHOR_MARK}${heading.id}${ANCHOR_MARK}`,
    );
  }
  return lines.join("\n");
};

/** Finds the blocks of a page and swaps each for a slot fence. */
export const prepare = (source: string): Prepared => {
  const lines = anchored(source).split("\n");
  const out: string[] = [];
  const blocks: Block[] = [];
  // Where the last code block that names a tab is, so that the next one that does joins it.
  let tabbed: { block: number; outLength: number } | undefined;

  // A slot inside a list item keeps the item's indent, so the list goes on around it; one at the
  // margin gets blank lines on both sides.
  const place = (block: Block, indent = ""): void => {
    if (indent === "") out.push("");
    out.push(`${indent}\`\`\`${SLOT_LANGUAGE}`, `${indent}${blocks.length}`, `${indent}\`\`\``);
    if (indent === "") out.push("");
    blocks.push(block);
  };

  for (let index = 0; index < lines.length; index++) {
    const line = lines[index] ?? "";
    const fence = FENCE_OPEN.exec(line);
    if (fence !== null) {
      const indent = fence[1] ?? "";
      const end = fenceEnd(lines, index, fence[2] ?? "```");
      const info = parseInfo(fence[3] ?? "");
      const body = dedent(lines.slice(index + 1, end), indent.length);
      index = end;
      // A word inside a quoted value, as in `title="an example"`, is not the flag.
      if (EXAMPLE_INFO.test((fence[3] ?? "").trim().replace(/"[^"]*"|'[^']*'/g, '""'))) {
        place({ kind: "example", code: body }, indent);
        tabbed = undefined;
        continue;
      }
      if (info.lang === "math") {
        place({ kind: "math", code: body }, indent);
        tabbed = undefined;
        continue;
      }
      if (info.lang === "npm") {
        const { tab: _tab, ...base } = info;
        place(
          {
            kind: "codegroup",
            items: PACKAGE_MANAGERS.map((manager) => ({
              ...base,
              lang: "bash",
              tab: manager,
              code: body
                .split("\n")
                .map((command) => convertCommand(command, manager))
                .join("\n"),
            })),
          },
          indent,
        );
        tabbed = undefined;
        continue;
      }
      const marked = readMarkers(body);
      const spec: CodeSpec = {
        ...info,
        code: marked.code,
        lines: [...info.lines, ...marked.lines],
        diff: info.diff || marked.diff,
      };
      const previous = tabbed === undefined ? undefined : blocks[tabbed.block];
      if (
        spec.tab !== undefined &&
        tabbed !== undefined &&
        previous !== undefined &&
        out.slice(tabbed.outLength).every(isBlank)
      ) {
        const earlier = previous.kind === "codegroup" ? previous.items : [];
        blocks[tabbed.block] = {
          kind: "codegroup",
          items: previous.kind === "code" ? [previous.spec, spec] : [...earlier, spec],
        };
        continue;
      }
      place({ kind: "code", spec }, indent);
      tabbed =
        spec.tab === undefined ? undefined : { block: blocks.length - 1, outLength: out.length };
      continue;
    }
    const opening = DIRECTIVE_OPEN.exec(line);
    const end = opening === null ? -1 : directiveEnd(lines, index);
    if (opening !== null && end !== -1) {
      place({
        kind: "directive",
        name: opening[1] ?? "",
        attrs: parseAttributes(opening[2]),
        body: lines.slice(index + 1, end).join("\n"),
      });
      tabbed = undefined;
      index = end;
      continue;
    }
    const alert = ALERT_OPEN.exec(line);
    if (alert !== null) {
      const quoted = alert[2] === "" ? [] : [alert[2] ?? ""];
      let last = index;
      while (lines[last + 1]?.startsWith(">") === true) {
        last++;
        quoted.push((lines[last] ?? "").replace(/^>[ \t]?/, ""));
      }
      place({
        kind: "directive",
        name: ALERT_NAMES[(alert[1] ?? "").toLowerCase()] ?? "note",
        attrs: {},
        body: quoted.join("\n"),
      });
      tabbed = undefined;
      index = last;
      continue;
    }
    out.push(markLinkedImages(line));
  }
  return { markdown: out.join("\n"), blocks };
};
