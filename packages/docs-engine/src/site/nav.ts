import type { SiteGroup, SitePage, DocsSite, PageTranslation, SiteEntry } from "./config";
import { fenceAfter } from "../markdown/headings";
import { createLocales, type DocsLocales } from "./locales";
import {
  flattenPages,
  pathTo,
  siblingsOf,
  trailTo,
  type TrailOptions,
  type TrailStep,
  type TreeStep,
} from "./tree";

// What a site's documentation holds and in which order, as pure functions of its description
// (`defineDocsSite`). They read no file and use no bundler feature, so a build script and a bundler
// config can import them to know which pages to prerender.

/** The anchor of a page's heading in the language being read, given its anchor in the default one. */
export type AnchorOf<P extends SitePage = SitePage> = (page: P, fragment: string) => string;

/** What the navigation of a site answers; `createSiteNav` makes it. */
export interface SiteNav<L extends string = string> {
  readonly site: DocsSite<L>;
  readonly locales: DocsLocales<L>;
  /** The groups of the sidebar, in the default language. */
  readonly groups: readonly SiteGroup[];
  /** Every page, in the order of the sidebar. */
  readonly pages: readonly SitePage[];
  /** The address of a page, in a language. */
  readonly docPath: (page: SitePage, locale?: L) => string;
  /** Where the Markdown of a page is served, in a language: `/docs.md`, `/zh/docs/quickstart.md`. */
  readonly markdownPath: (page: SitePage, locale?: L) => string;
  /** The address of a page without a language: `/docs` and `/docs/quickstart`. */
  readonly basePath: (page: SitePage) => string;
  /** The file that holds a page's text in a language. */
  readonly contentFile: (file: string, locale: L) => string;
  /** The page at an address below the documentation: `""` and `"quickstart"`. */
  readonly pageBySlug: (slug: string) => SitePage | undefined;
  /** The page at an address with no language segment, such as `/docs/quickstart`. */
  readonly pageByPath: (path: string) => SitePage | undefined;
  /** Every address the site prerenders in each language: the landing page and the documentation. */
  readonly prerenderedPaths: readonly string[];
  /** The page before and the page after one, in the order of the sidebar. */
  readonly neighbours: (page: SitePage) => {
    readonly previous: SitePage | undefined;
    readonly next: SitePage | undefined;
  };
  /** The group a page is listed under, at the top of the sidebar's tree. */
  readonly groupOf: (page: SitePage) => SiteGroup | undefined;
  /**
   * The folders a page is in, the group first, each after the separator above it: `undefined`
   * for a page the sidebar does not list.
   */
  readonly pathOf: (page: SitePage) => readonly TreeStep[] | undefined;
  /** The steps of the trail above a page, from its group down (Fumadocs' breadcrumb options). */
  readonly trailOf: (page: SitePage, options?: TrailOptions) => readonly TrailStep[];
  /** What shares a page's folder with it, the page left out. */
  readonly siblingsOf: (page: SitePage) => readonly SiteEntry[];
  /** The label and the description a language has for a page, or the page's own. */
  readonly pageText: (
    page: Pick<SitePage, "file" | "label" | "description">,
    locale: L,
  ) => PageTranslation;
  /**
   * The title a language has for a group, or the group's own. A folder's title, a separator and
   * the label of a link of the sidebar are translated the same way.
   */
  readonly groupTitle: (title: string, locale: L) => string;
  /** Where a link of a Markdown file goes on the site. */
  readonly resolveLink: (fromFile: string, href: string, locale?: L, anchorOf?: AnchorOf) => string;
  /** The Markdown of a file with the destination of each of its links resolved. */
  readonly rewriteLinks: (
    fromFile: string,
    markdown: string,
    locale?: L,
    anchorOf?: AnchorOf,
  ) => string;
  /** Where a page's file is in the repository's editor, for the "Edit this page" link. */
  readonly editUrl: (page: SitePage, locale?: L) => string;
  /** Where a reader reports a problem with a page: a new issue that names the page and its address. */
  readonly feedbackUrl: (page: SitePage, title: string, locale?: L) => string;
  /** Where a reader asks an assistant about a page: it opens with a prompt that names the page. */
  readonly assistantUrl: (assistant: "claude" | "chatgpt", page: SitePage, locale?: L) => string;
}

const dirname = (file: string): string => file.slice(0, Math.max(0, file.lastIndexOf("/")));

/** Resolves `.` and `..` in a path from the repository root; `undefined` when it leaves the root. */
const normalize = (path: string): string | undefined => {
  const parts: string[] = [];
  for (const part of path.split("/")) {
    if (part === "" || part === ".") continue;
    if (part !== "..") {
      parts.push(part);
    } else if (parts.pop() === undefined) {
      return undefined;
    }
  }
  return parts.join("/");
};

/** The text without the slashes at its start and at its end, found by one pass from each end. */
export const trimSlashes = (text: string): string => {
  let start = 0;
  let end = text.length;
  while (start < end && text[start] === "/") start++;
  while (end > start && text[end - 1] === "/") end--;
  return text.slice(start, end);
};

const SPACE = /\s/;
const isSpace = (ch: string | undefined): boolean => ch !== undefined && SPACE.test(ch);

/**
 * The text with the destination of each `](destination)` or `](destination "title")` replaced by
 * `map(destination)`: a destination is a run with no `)` and no space, and a title is a quoted
 * text after spaces. Read left to right in one pass, not with a regular expression: where a `](`
 * has no `)` or no closing quote after it, every later `](` would read the same text again, so
 * what each look-ahead finds is found once and kept for as long as the openings after it reach it.
 */
export const mapLinkDestinations = (text: string, map: (href: string) => string): string => {
  let out = "";
  let copied = 0;
  let from = 0;
  // The first `)` or space at or after the destination being read.
  let stop = -1;
  // For the spaces that `stop` begins: where they end and the closing quote of the title.
  let titled = -1;
  let quoteAt = -1;
  let closeQuote = -1;
  for (;;) {
    const open = text.indexOf("](", from);
    if (open === -1) break;
    from = open + 1;
    const start = open + 2;
    if (stop < start) {
      stop = start;
      while (stop < text.length && text[stop] !== ")" && !isSpace(text[stop])) stop++;
    }
    if (stop === start || stop >= text.length) continue;
    let end = stop + 1;
    if (text[stop] !== ")") {
      if (titled !== stop) {
        titled = stop;
        quoteAt = stop;
        while (isSpace(text[quoteAt])) quoteAt++;
        closeQuote = text[quoteAt] === '"' ? text.indexOf('"', quoteAt + 1) : -1;
      }
      if (closeQuote === -1 || text[closeQuote + 1] !== ")") continue;
      end = closeQuote + 2;
    }
    out += `${text.slice(copied, start)}${map(text.slice(start, stop))}${text.slice(stop, end)}`;
    copied = from = end;
  }
  return out + text.slice(copied);
};

/**
 * The Markdown with each piece of its prose replaced by `map(piece)`: code, fenced or inline, is
 * left alone. A piece is a line, or the part of a line between two spans of inline code. Fences
 * open and close as `headingsOf` reads them (`fenceAfter`), so the page's links, its graph and
 * its outline read the same prose.
 */
export const mapProse = (markdown: string, map: (piece: string) => string): string => {
  let fence: string | undefined;
  return markdown
    .split("\n")
    .map((line) => {
      const before = fence;
      fence = fenceAfter(line, fence);
      if (before !== undefined || fence !== undefined) return line;
      // Text outside inline code is every other piece of the line once it is split on backticks.
      return line
        .split(/(`[^`]*`)/)
        .map((piece, index) => (index % 2 === 1 ? piece : map(piece)))
        .join("");
    })
    .join("\n");
};

/**
 * The Markdown with the destination of each of its links replaced by `map(destination)`, as
 * `mapLinkDestinations` does, in the prose only: code, fenced or inline, is left alone.
 */
export const mapProseLinks = (markdown: string, map: (href: string) => string): string =>
  mapProse(markdown, (piece) => mapLinkDestinations(piece, map));

// A language's words are looked up as an own property, so a file or a title that is the name of
// something every object has (`constructor`) is no translation.
const own = <T>(table: Readonly<Record<string, T>> | undefined, key: string): T | undefined =>
  table !== undefined && Object.hasOwn(table, key) ? table[key] : undefined;

/** A site's navigation: every function of its pages and addresses that needs no file. */
export const createSiteNav = <L extends string>(
  site: DocsSite<L>,
  locales: DocsLocales<L> = createLocales(site.languages),
): SiteNav<L> => {
  const { DEFAULT_LOCALE, LOCALES, withLocale } = locales;
  const groups = site.groups;
  const pages = flattenPages(groups);
  const { origin, docsBase, translationsRoot, repository } = site;
  const repositoryBranch = repository.branch ?? "main";

  const docPath = (page: SitePage, locale: L = DEFAULT_LOCALE): string =>
    withLocale(page.slug === "" ? docsBase : `${docsBase}/${page.slug}`, locale);
  const markdownPath = (page: SitePage, locale: L = DEFAULT_LOCALE): string =>
    `${docPath(page, locale)}.md`;
  const basePath = (page: SitePage): string => docPath(page, DEFAULT_LOCALE);

  const contentFile = (file: string, locale: L): string => {
    if (locale === DEFAULT_LOCALE) return file;
    return file.startsWith(`${translationsRoot}/`)
      ? file.replace(`${translationsRoot}/`, `${translationsRoot}/${locale}/`)
      : `${translationsRoot}/${locale}/${file}`;
  };

  const pageBySlug = (slug: string): SitePage | undefined => {
    const wanted = trimSlashes(slug);
    return pages.find((page) => page.slug === wanted);
  };
  const pageByPath = (path: string): SitePage | undefined =>
    pages.find((page) => basePath(page) === path);

  const prerenderedPaths = LOCALES.flatMap((locale) => [
    withLocale("/", locale),
    ...pages.map((page) => docPath(page, locale)),
  ]);

  const neighbours = (page: SitePage) => {
    const index = pages.findIndex((candidate) => candidate.file === page.file);
    return { previous: pages[index - 1], next: pages[index + 1] };
  };
  const pathOf = (page: SitePage): readonly TreeStep[] | undefined => pathTo(groups, page.file);
  const groupOf = (page: SitePage): SiteGroup | undefined =>
    groups.find((group) => flattenPages([group]).some((candidate) => candidate.file === page.file));

  const pageText = (
    page: Pick<SitePage, "file" | "label" | "description">,
    locale: L,
  ): PageTranslation => own(site.translations?.[locale]?.pages, page.file) ?? page;
  const groupTitle = (title: string, locale: L): string =>
    own(site.translations?.[locale]?.groups, title) ?? title;

  const resolveLink = (
    fromFile: string,
    href: string,
    locale: L = DEFAULT_LOCALE,
    anchorOf: AnchorOf = (_page, fragment) => fragment,
  ): string => {
    if (href.startsWith("#") || /^[a-z][a-z0-9+.-]*:/i.test(href) || href.startsWith("//")) {
      return href;
    }
    if (href.startsWith("/")) {
      // An address of the site stays in the language the reader is reading in.
      const [path = "", fragment] = href.split("#");
      const page = pageByPath(path);
      if (page !== undefined && fragment !== undefined) {
        return `${docPath(page, locale)}#${anchorOf(page, fragment)}`;
      }
      return `${withLocale(path, locale)}${fragment === undefined ? "" : `#${fragment}`}`;
    }
    const hashAt = href.indexOf("#");
    const target = hashAt === -1 ? href : href.slice(0, hashAt);
    const hash = hashAt === -1 ? "" : href.slice(hashAt);
    const file = normalize(`${dirname(fromFile)}/${target}`);
    if (file === undefined) return href;
    const page = pages.find((candidate) => candidate.file === file);
    if (page !== undefined) {
      const anchor = hash === "" ? "" : `#${anchorOf(page, hash.slice(1))}`;
      return `${docPath(page, locale)}${anchor}`;
    }
    return `${repository.url}/blob/${repositoryBranch}/${file}${hash}`;
  };

  const rewriteLinks = (
    fromFile: string,
    markdown: string,
    locale: L = DEFAULT_LOCALE,
    anchorOf?: AnchorOf,
  ): string => mapProseLinks(markdown, (href) => resolveLink(fromFile, href, locale, anchorOf));

  const editUrl = (page: SitePage, locale: L = DEFAULT_LOCALE): string =>
    `${repository.url}/edit/${repositoryBranch}/${contentFile(page.file, locale)}`;

  const feedbackUrl = (page: SitePage, title: string, locale: L = DEFAULT_LOCALE): string => {
    const pageUrl = `${origin}${docPath(page, locale)}`;
    const query = new URLSearchParams({
      title: repository.feedbackTitle?.(title) ?? `Docs: ${title}`,
      body: repository.feedbackBody?.(pageUrl) ?? `Page: ${pageUrl}\n\nWhat is wrong or missing?\n`,
      labels: repository.feedbackLabel ?? "documentation",
    });
    return `${repository.url}/issues/new?${query}`;
  };

  // ChatGPT takes the prompt in `prompt`; it redirects the older `q` to it, and that redirect can lose
  // the text (Fumadocs moved its link to `prompt` for this reason).
  const assistantUrl = (
    assistant: "claude" | "chatgpt",
    page: SitePage,
    locale: L = DEFAULT_LOCALE,
  ): string => {
    const markdownUrl = `${origin}${markdownPath(page, locale)}`;
    const prompt =
      site.assistantPrompt?.(markdownUrl) ?? `Read ${markdownUrl} so I can ask questions about it.`;
    return assistant === "claude"
      ? `https://claude.ai/new?${new URLSearchParams({ q: prompt })}`
      : `https://chatgpt.com/?${new URLSearchParams({ prompt, hints: "search" })}`;
  };

  return {
    site,
    locales,
    groups,
    pages,
    docPath,
    markdownPath,
    basePath,
    contentFile,
    pageBySlug,
    pageByPath,
    prerenderedPaths,
    neighbours,
    groupOf,
    pathOf,
    trailOf: (page, options) => trailTo(groups, page, options),
    siblingsOf: (page) => siblingsOf(groups, page.file),
    pageText,
    groupTitle,
    resolveLink,
    rewriteLinks,
    editUrl,
    feedbackUrl,
    assistantUrl,
  };
};
