import { splitFrontmatter } from "./frontmatter";
import { headingsOf } from "./headings";
import { plainInMdx, type NotPlainInMdx } from "./plainInMdx";
import { directiveEnd, fenceEnd, matchDirective, matchFence, parseAttributes } from "./prepare";

// Content reused from other files, as Fumadocs' Remark Include does it (fumadocs-core, MIT;
// apps/site/THIRD_PARTY.md): a line `::include[./file.md]` (or `<include>./file.md</include>` in
// MDX) is replaced by the file. A Markdown or MDX file is taken in as part of the page, its own
// includes too; any other file becomes a code block. `#name` after the path takes only a part: a
// `:::section{#name}` container (`<section id="name">` in MDX) or the text under the heading whose
// anchor is `name` of a page, and a `#region name` … `#endregion` of a code file. This runs on the
// text of a page before anything else reads it, so the page, its table of contents, its search
// entries and its Markdown for a model all hold what was included.
//
// An include reads any file the host can read: write only paths of the site's own files.

/** One include: the path as written (`./a.md#part`), and the attributes it was given. */
export interface IncludeRequest {
  readonly spec: string;
  readonly attrs: Readonly<Record<string, string>>;
}

/** Reads a file by its path, or gives `undefined` when there is none. */
export type ReadFile = (path: string) => string | undefined;

export interface IncludeOptions {
  /** Reads the files an include names, by their path (see `resolveIncludePath`). */
  readonly read: ReadFile;
  /** Where `cwd` resolves a path from: the directory the host's paths start at (by default, ""). */
  readonly root?: string;
  /**
   * Checks that a `.md` file included into an `.mdx` page, made plain for it (`plainInMdx`), reads
   * there as on its own page: the line that does not, or `undefined`. The build passes one that
   * parses both; without one, the escaping alone is done.
   */
  readonly checkPlainInMdx?: (original: string, plain: string) => NotPlainInMdx | undefined;
}

/** The forms of `<include …>` read as one line: `<include lang="ts">./a.ts</include>`. */
const OPEN_TAG = "<include";
const CLOSE_TAG = "</include>";

/** The attributes of an opening tag, `<include …>`, and where the tag ends; undefined for no tag. */
const openTag = (text: string): { attrs: string; end: number } | undefined => {
  if (!text.startsWith(OPEN_TAG)) return undefined;
  const after = text[OPEN_TAG.length];
  if (after !== ">" && after !== " " && after !== "\t") return undefined;
  const close = text.indexOf(">", OPEN_TAG.length);
  return close === -1 ? undefined : { attrs: text.slice(OPEN_TAG.length, close), end: close + 1 };
};

/**
 * The include a line is, without the blanks around it: `::include[./a.md]{lang=md}` (exactly two
 * colons) or `<include lang="md">./a.md</include>`. An opening tag alone on its line starts an
 * include over several lines, which `expandIncludes` reads.
 */
export const matchInclude = (line: string): IncludeRequest | undefined => {
  const text = line.trim();
  if (text.startsWith("::include[") && text[2] !== ":") {
    const close = text.indexOf("]", 10);
    if (close === -1) return undefined;
    const rest = text.slice(close + 1);
    if (rest !== "" && !(rest.startsWith("{") && rest.endsWith("}"))) return undefined;
    return {
      spec: text.slice(10, close).trim(),
      attrs: parseAttributes(rest === "" ? "" : rest.slice(1, -1)),
    };
  }
  const tag = openTag(text);
  if (tag === undefined || !text.endsWith(CLOSE_TAG)) return undefined;
  return {
    spec: text.slice(tag.end, text.length - CLOSE_TAG.length).trim(),
    attrs: parseAttributes(tag.attrs),
  };
};

/** The directory part of a path: everything before its last `/`. */
const directoryOf = (path: string): string => {
  const slash = path.lastIndexOf("/");
  return slash === -1 ? "" : path.slice(0, slash);
};

/**
 * The path an include names, from the directory of the file it is in, or from `root` with `cwd`:
 * `.` and `..` resolved, so `docs/a/b.md` and `../c.md` make `docs/c.md`. A path that climbs above
 * where it starts stays at the top.
 */
export const resolveIncludePath = (from: string, path: string): string => {
  const absolute = from.startsWith("/");
  const parts: string[] = [];
  for (const part of `${from}/${path}`.split("/")) {
    if (part === "" || part === ".") continue;
    if (part === "..") parts.pop();
    else parts.push(part);
  }
  return `${absolute ? "/" : ""}${parts.join("/")}`;
};

/** Whether `word` starts `text` at `at`, in any mix of the ASCII cases. */
const startsWithWord = (text: string, at: number, word: string): boolean =>
  text.slice(at, at + word.length).toLowerCase() === word;

const COMMENT_OPENERS = ["<!--", "/*", "(*", "//", "--", "::", "@rem", "rem", "#pragma", "#"];
const COMMENT_CLOSERS = ["-->", "*/", "*)"];

/**
 * Whether a line of code starts or ends a region, and its name: the markers of VS Code, as
 * Fumadocs and VitePress read them: `// #region name`, `<!-- #region name -->`, `/* #region name *\/`,
 * `# region name`, `# #region name`, `#Region name`, `#pragma region name`, `REM #region name`, and the same with
 * `endregion` (or `End Region`). Read by hand, in one pass over the line.
 */
export const regionMark = (line: string): { kind: "start" | "end"; name: string } | undefined => {
  const text = line.trim();
  const opener = COMMENT_OPENERS.find((candidate) => startsWithWord(text, 0, candidate));
  if (opener === undefined) return undefined;
  let at = opener.length;
  while (text[at] === " " || text[at] === "\t") at++;
  if (text[at] === "#") at++;
  const word = ["endregion", "end region", "region"].find((candidate) =>
    startsWithWord(text, at, candidate),
  );
  if (word === undefined) return undefined;
  at += word.length;
  const next = text[at];
  if (
    next !== undefined &&
    next !== " " &&
    next !== "\t" &&
    !COMMENT_CLOSERS.some((c) => text.startsWith(c, at))
  ) {
    return undefined;
  }
  let name = text.slice(at);
  const closer = COMMENT_CLOSERS.find((candidate) => name.trimEnd().endsWith(candidate));
  if (closer !== undefined) name = name.trimEnd().slice(0, -closer.length);
  return { kind: word === "region" ? "start" : "end", name: name.trim() };
};

/** Lines without the indent they all share. */
const dedentLines = (lines: readonly string[]): string => {
  let indent = Number.POSITIVE_INFINITY;
  for (const line of lines) {
    const start = line.length - line.trimStart().length;
    if (line.trim() !== "") indent = Math.min(indent, start);
  }
  const cut = indent === Number.POSITIVE_INFINITY ? 0 : indent;
  return lines.map((line) => line.slice(cut)).join("\n");
};

/**
 * The lines of a region of code, without their shared indent, or undefined when the code has no
 * region of that name. Regions nest; an `#endregion` with no name ends the innermost one.
 */
export const codeRegion = (code: string, name: string): string | undefined => {
  const lines = code.split("\n");
  const start = lines.findIndex((line) => {
    const mark = regionMark(line);
    return mark?.kind === "start" && mark.name === name;
  });
  if (start === -1) return undefined;
  const taken: string[] = [];
  let depth = 1;
  for (const line of lines.slice(start + 1)) {
    const mark = regionMark(line);
    if (mark?.kind === "start") depth++;
    else if (mark?.kind === "end") depth = mark.name === name ? 0 : depth - 1;
    else {
      taken.push(line);
      continue;
    }
    if (depth === 0) return dedentLines(taken);
  }
  return undefined;
};

/** The `id` of a `<section id="…">` opening tag at the start of a line, and where the tag ends. */
const sectionTag = (text: string): { id: string; end: number } | undefined => {
  if (!text.startsWith("<section") || !" \t>".includes(text[8] ?? "")) return undefined;
  const close = text.indexOf(">", 8);
  if (close === -1) return undefined;
  const id = parseAttributes(text.slice(8, close))["id"];
  return id === undefined ? undefined : { id, end: close + 1 };
};

/**
 * The part of a Markdown or MDX file that `#name` names: the body of a `:::section{#name}`
 * container or of a `<section id="name">` element, or else the heading whose anchor is `name` and
 * what follows it up to the next heading of its level or above. Undefined when there is none.
 */
export const markdownSection = (markdown: string, name: string): string | undefined => {
  const lines = markdown.split("\n");
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index] ?? "";
    const fence = matchFence(line);
    if (fence !== undefined) {
      index = fenceEnd(lines, index, fence.marks);
      continue;
    }
    const opening = matchDirective(line);
    if (opening?.name === "section" && opening.attrs?.trim() === `#${name}`) {
      const end = directiveEnd(lines, index);
      if (end !== -1) return lines.slice(index + 1, end).join("\n");
    }
    const tag = sectionTag(line.trim());
    if (tag?.id === name) {
      const text = line.trim().slice(tag.end);
      if (text.endsWith("</section>")) return text.slice(0, -10).trim();
      const close = lines.findIndex((other, at) => at > index && other.trim() === "</section>");
      if (close !== -1) return lines.slice(index + 1, close).join("\n");
    }
  }
  const headings = headingsOf(markdown);
  const at = headings.findIndex((heading) => heading.id === name);
  const heading = headings[at];
  if (heading === undefined) return undefined;
  const next = headings.slice(at + 1).find((other) => other.level <= heading.level);
  return lines
    .slice(heading.line, next?.line ?? lines.length)
    .join("\n")
    .trimEnd();
};

/** Whether a path names a Markdown or an MDX file, which is taken in as text, not as code. */
const isMarkdown = (path: string): boolean => path.endsWith(".md") || path.endsWith(".mdx");

/**
 * The extension of a file's name, the language of its code block: what follows the last dot of its
 * last part (`Dockerfile` and `.env` have none), never a part of the folders above it.
 */
const extensionOf = (path: string): string => {
  const name = path.slice(path.lastIndexOf("/") + 1);
  const dot = name.lastIndexOf(".");
  return dot <= 0 ? "" : name.slice(dot + 1);
};

/** A fence that no run of backticks in the code closes. */
const fenceFor = (code: string): string => {
  let longest = 0;
  let run = 0;
  for (const ch of code) {
    run = ch === "`" ? run + 1 : 0;
    longest = Math.max(longest, run);
  }
  return "`".repeat(Math.max(3, longest + 1));
};

/** What an include is replaced by, already expanded itself. */
const included = (
  request: IncludeRequest,
  file: string,
  options: IncludeOptions,
  stack: readonly string[],
): string => {
  const hash = request.spec.lastIndexOf("#");
  const path = hash === -1 ? request.spec : request.spec.slice(0, hash);
  const part = hash === -1 ? undefined : request.spec.slice(hash + 1);
  const target =
    request.attrs["cwd"] === undefined
      ? resolveIncludePath(directoryOf(file), path)
      : resolveIncludePath(options.root ?? "", path);
  if (stack.includes(target)) {
    throw new Error(
      `${file}: the includes go round in a circle: ${[...stack, target].join(" -> ")}`,
    );
  }
  let content: string | undefined;
  try {
    content = options.read(target);
  } catch (error) {
    // A file the host refuses to read: the page and its include are named, so it can be found.
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`${file}: ${request.spec}: ${reason}`, { cause: error });
  }
  if (content === undefined) {
    throw new Error(`${file}: cannot include ${request.spec}: there is no file ${target}`);
  }
  const lang = request.attrs["lang"];
  if (lang !== undefined || !isMarkdown(target)) {
    const code = part === undefined ? content.replace(/\r?\n$/, "") : codeRegion(content, part);
    if (code === undefined) {
      throw new Error(`${file}: cannot include ${request.spec}: ${target} has no region ${part}`);
    }
    const fence = fenceFor(code);
    const meta = request.attrs["meta"];
    // A file with no extension has no language; `text` holds the place of one before a meta, which
    // would read as the language otherwise.
    const language = lang ?? extensionOf(target);
    const info = meta === undefined ? language : `${language === "" ? "text" : language} ${meta}`;
    return `${fence}${info}\n${code}\n${fence}`;
  }
  const body = splitFrontmatter(content).body;
  const text = part === undefined ? body : markdownSection(body, part);
  if (text === undefined) {
    throw new Error(
      `${file}: cannot include ${request.spec}: ${target} has no section or heading ${part}`,
    );
  }
  const expanded = expandWith(text.trim(), target, options, [...stack, target]);
  if (!file.endsWith(".mdx") || target.endsWith(".mdx")) return expanded;
  // A Markdown file in an MDX page: plain Markdown there too, or the build stops at the line.
  const plain = plainInMdx(expanded);
  const wrong = typeof plain === "string" ? options.checkPlainInMdx?.(expanded, plain) : plain;
  if (wrong !== undefined) {
    // The line in the file itself: the included text starts after its frontmatter and, for a part,
    // where that part starts. After its own includes are taken in, the line is in that text.
    const own = expanded === text.trim();
    const start = own ? Math.max(0, content.indexOf(text.trim())) : 0;
    const line = content.slice(0, start).split("\n").length - 1 + wrong.line;
    throw new Error(
      `${file}: cannot include ${request.spec}: line ${line} of ${target}` +
        `${own ? "" : " with its own includes taken in"}: ${wrong.reason}`,
    );
  }
  return typeof plain === "string" ? plain : expanded;
};

const expandWith = (
  source: string,
  file: string,
  options: IncludeOptions,
  stack: readonly string[],
): string => {
  // A page with no include, as most are, is returned as it is, without a pass over its lines.
  if (!source.includes("include")) return source;
  const lines = source.split("\n");
  const out: string[] = [];
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index] ?? "";
    const fence = matchFence(line);
    if (fence !== undefined) {
      // The lines of a code block are its text, never an include.
      const end = fenceEnd(lines, index, fence.marks);
      out.push(...lines.slice(index, end + 1));
      index = end;
      continue;
    }
    const indent = line.slice(0, line.length - line.trimStart().length);
    let request = matchInclude(line);
    // `<include …>` alone on its line, its path on the lines below, up to `</include>`.
    const tag = request === undefined ? openTag(line.trim()) : undefined;
    if (tag !== undefined && tag.end === line.trim().length) {
      const close = lines.findIndex((other, at) => at > index && other.trim() === CLOSE_TAG);
      if (close !== -1) {
        request = {
          spec: lines
            .slice(index + 1, close)
            .map((other) => other.trim())
            .join(""),
          attrs: parseAttributes(tag.attrs),
        };
        index = close;
      }
    }
    if (request === undefined) {
      out.push(line);
      continue;
    }
    const text = included(request, file, options, stack);
    out.push(...text.split("\n").map((part) => (part === "" ? part : `${indent}${part}`)));
  }
  return out.join("\n");
};

/**
 * A page with each of its includes replaced by what it names. `file` is the page's own path, which
 * relative paths start from. Throws when a file is missing, has no such part, or includes itself,
 * so a build stops at the line that is wrong instead of showing a page with a hole in it.
 */
export const expandIncludes = (source: string, file: string, options: IncludeOptions): string =>
  expandWith(source, file, options, [file]);
