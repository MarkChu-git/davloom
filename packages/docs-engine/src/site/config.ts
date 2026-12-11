import { linkHrefProblem } from "./href";
import type { DocsLanguages } from "./locales";

// What a host describes its site with, once, as plain data: its name and address, its languages,
// its pages in the order of the sidebar, and what a translation says of each. Everything else in
// this package (the navigation, the search, the sitemap) is computed from it and the Markdown.

/** A page of the documentation. */
export interface SitePage {
  /** The page's path below the documentation's address; "" is the first page, at that address itself. */
  readonly slug: string;
  /** The Markdown file, by the path the host's sources have for it. */
  readonly file: string;
  /** The label in the sidebar and in search, shorter than the page's own title. */
  readonly label: string;
  /** What the page says in a sentence, for search engines and the search dialog. */
  readonly description: string;
  /** The name of the icon before the label in the sidebar, which the host's `icons` resolve. */
  readonly icon?: string;
}

/**
 * A link in the sidebar to an address that is no page of the documentation, such as the source
 * code (Fumadocs' `[Text](url)` item of `meta.json`).
 */
export interface SiteLink {
  readonly label: string;
  /** An address of the site (`/reference`) or of another one (`https://…`). */
  readonly href: string;
  readonly icon?: string;
  /**
   * Opens in a new tab, with an icon that says so. By default an address with a scheme
   * (`https:`) or that starts with `//` is external, as Fumadocs' `Link` decides.
   */
  readonly external?: boolean;
}

/** A label between the entries of a group or a folder (Fumadocs' `---Label---` item). */
export interface SiteSeparator {
  readonly separator: string;
}

/**
 * A folder of the sidebar: a titled list of entries, which may be folders too. With `index` the
 * folder's own title is a link to that page, as Fumadocs' folder with an `index.mdx`.
 */
export interface SiteFolder {
  readonly title: string;
  readonly pages: readonly SiteEntry[];
  readonly icon?: string;
  /** The page the folder's title opens; it is listed before the entries, in the pager too. */
  readonly index?: SitePage;
  /**
   * Whether a reader can fold the folder. A folder inside a group folds by default (Fumadocs'
   * `collapsible`, default `true`); a group, the top level, is an always-open section by default.
   */
  readonly collapsible?: boolean;
  /**
   * Whether the folder starts open. By default it starts open when it holds the page being read,
   * or when it is no deeper than the sidebar's `defaultOpenLevel`.
   */
  readonly defaultOpen?: boolean;
}

/** An entry of a group or a folder of the sidebar. */
export type SiteEntry = SitePage | SiteLink | SiteSeparator | SiteFolder;

/**
 * A titled group of pages in the sidebar: the top level of its tree. Its entries are pages and, as
 * in Fumadocs' `meta.json`, folders, separators and links.
 */
export type SiteGroup = SiteFolder;

/** How the sidebar draws its tree. */
export interface DocsSidebarOptions {
  /**
   * The depth to which folders start open, counting a group as 1 (Fumadocs' `defaultOpenLevel`).
   * Default 0: a folder starts open only when it holds the page being read or says `defaultOpen`.
   */
  readonly defaultOpenLevel?: number;
}

/** What a translation says of a page. */
export interface PageTranslation {
  readonly label: string;
  readonly description: string;
}

/** What a language says of the navigation, where the default language's own words are the data. */
export interface DocsTranslations {
  /**
   * A group's title in the language, by the title the group has in the default language. A
   * folder's title, a separator and a link's label are looked up here the same way.
   */
  readonly groups?: Readonly<Record<string, string>>;
  /** A page's label and description in the language, by the page's file. */
  readonly pages?: Readonly<Record<string, PageTranslation>>;
}

/** The text of the links to a page's source, to a report of a problem and to an assistant. */
export interface DocsRepository {
  /** The address of the repository, without a trailing slash: `https://github.com/owner/name`. */
  readonly url: string;
  /** The branch the files are edited on. Default `main`. */
  readonly branch?: string;
  /** The label a new issue carries. Default `documentation`. */
  readonly feedbackLabel?: string;
  /** The title of the issue a reader opens about a page, from the page's title. Default `Docs: {title}`. */
  readonly feedbackTitle?: (pageTitle: string) => string;
  /** The body of that issue, from the page's address. Default names the page and asks what is wrong. */
  readonly feedbackBody?: (pageUrl: string) => string;
}

/** The picture a link to the site shows in a chat or a feed. */
export interface DocsShareImage {
  /** Where the picture is served: `/og.png`. */
  readonly path: string;
  readonly width: number;
  readonly height: number;
}

/** What `defineDocsSite` takes. */
export interface DocsSiteConfig<L extends string = string> {
  /** The site's name: `og:site_name` and the first line of `llms.txt`. */
  readonly name: string;
  /** Where the site is served, with no trailing slash: for absolute canonical and alternate links. */
  readonly origin: string;
  readonly languages: DocsLanguages<L>;
  /** The pages, in groups, in the order of the sidebar, in the default language. */
  readonly groups: readonly SiteGroup[];
  /** Where the documentation is served: `/docs` (the default) puts the first page at `/docs`. */
  readonly docsBase?: string;
  /**
   * Where the other languages' files are: `content` reads the file of a page `docs/a.md` in `de` as
   * `content/de/docs/a.md`, and a file that is under `content` already, `content/b.md`, as
   * `content/de/b.md`. The default language reads each page's own file.
   */
  readonly translationsRoot: string;
  readonly translations?: Readonly<Partial<Record<L, DocsTranslations>>>;
  readonly repository: DocsRepository;
  /** The prompt a reader's assistant opens with, from the address of the page's Markdown. */
  readonly assistantPrompt?: (markdownUrl: string) => string;
  /** The card of a shared link. Without one, a page's head has no image tags. */
  readonly shareImage?: DocsShareImage;
  /** How the sidebar draws its tree of groups and folders. */
  readonly sidebar?: DocsSidebarOptions;
}

/** A site, as `defineDocsSite` checked it, with each default filled in. */
export interface DocsSite<L extends string = string> extends DocsSiteConfig<L> {
  readonly docsBase: string;
}

/** Whether an entry of the sidebar is a page. */
export const isSitePage = (entry: SiteEntry): entry is SitePage => "slug" in entry;
/** Whether an entry of the sidebar is a folder. */
export const isSiteFolder = (entry: SiteEntry): entry is SiteFolder => "title" in entry;
/** Whether an entry of the sidebar is a link to an address that is no page. */
export const isSiteLink = (entry: SiteEntry): entry is SiteLink =>
  "href" in entry && !("slug" in entry);

const fail = (message: string): never => {
  throw new Error(`defineDocsSite: ${message}`);
};

/**
 * Checks a site's description and answers it with the defaults filled in. It throws for what would
 * make two pages share an address or a file, or an address that is not one.
 */
export const defineDocsSite = <const L extends string>(config: DocsSiteConfig<L>): DocsSite<L> => {
  const docsBase = config.docsBase ?? "/docs";
  if (!/^\/[^/]+(?:\/[^/]+)*$/.test(docsBase)) fail(`docsBase ${docsBase} is not a path`);
  if (!/^https?:\/\/[^/]+$/.test(config.origin)) {
    fail(`origin ${config.origin} must be an address with no path or trailing slash`);
  }
  if (config.translationsRoot.endsWith("/")) fail("translationsRoot must have no trailing slash");
  const slugs = new Set<string>();
  const files = new Set<string>();
  const addPage = (page: SitePage) => {
    if (slugs.has(page.slug)) fail(`two pages have the slug "${page.slug}"`);
    if (files.has(page.file)) fail(`two pages have the file ${page.file}`);
    slugs.add(page.slug);
    files.add(page.file);
  };
  const addFolder = (folder: SiteFolder) => {
    if (folder.title.trim() === "") fail("a group or a folder has no title");
    if (folder.index !== undefined) addPage(folder.index);
    for (const entry of folder.pages) {
      if (isSitePage(entry)) addPage(entry);
      else if (isSiteFolder(entry)) addFolder(entry);
      else if (isSiteLink(entry)) {
        const problem = linkHrefProblem(entry.href);
        if (problem !== undefined) fail(`the link "${entry.label}" ${problem}`);
      } else if (entry.separator.trim() === "") fail("a separator has no label");
    }
  };
  config.groups.forEach(addFolder);
  const level = config.sidebar?.defaultOpenLevel;
  if (level !== undefined && !(Number.isInteger(level) && level >= 0)) {
    fail(`sidebar.defaultOpenLevel ${level} is not a whole number of levels`);
  }
  return { ...config, docsBase };
};
