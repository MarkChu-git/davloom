import { DEFAULT_LOCALE, LOCALES, withLocale, type Locale } from "../i18n/locale";

// What the documentation holds and in which order. Pure data and pure functions: vite.config.ts
// imports this file to know which pages to prerender, so it reads no file and uses no Vite feature.

/** The repository the documentation describes; links to files that are not pages point into it. */
export const REPOSITORY_URL = "https://github.com/MarkChu-git/davloom";

/** Where the site is served, for the absolute addresses of its canonical and alternate links. */
export const SITE_URL = "https://davloom.hanyang.app";

export interface DocPage {
  /** The page's path below /docs; "" is the first page, at /docs itself. */
  readonly slug: string;
  /** The Markdown file, from the repository root. */
  readonly file: string;
  /** The label in the sidebar and in search, shorter than the page's own title. */
  readonly label: string;
  /** What the page says in a sentence, for search engines and the search dialog. */
  readonly description: string;
}

interface DocGroup {
  readonly title: string;
  readonly pages: readonly DocPage[];
}

// Files under docs/ are the project's own documents, read as they are; files under
// apps/site/content/ are written for the site. The internal documents (CI, the phase 0
// measurements, the release notes) stay out.
export const DOC_GROUPS: readonly DocGroup[] = [
  {
    title: "Get started",
    pages: [
      {
        slug: "",
        file: "apps/site/content/introduction.md",
        label: "Introduction",
        description: "What Davloom is, what it speaks and where it runs.",
      },
      {
        slug: "quickstart",
        file: "apps/site/content/quickstart.md",
        label: "Setup guide",
        description:
          "A quickstart: deploy Davloom on Cloudflare's free plan or with Docker, then create your account.",
      },
      {
        slug: "connect",
        file: "apps/site/content/connect.md",
        label: "Connect your device",
        description:
          "Open Davloom as a drive in Finder, Windows Explorer, rclone or Linux, using an API Key.",
      },
    ],
  },
  {
    title: "Install and run",
    pages: [
      {
        slug: "deployment/cloudflare",
        file: "docs/deployment/cloudflare.md",
        label: "Deploy on Cloudflare",
        description: "Deploy with the button or by hand, and the limits of Cloudflare's free plan.",
      },
      {
        slug: "deployment/docker",
        file: "docs/deployment/docker.md",
        label: "Docker",
        description:
          "Run it on your own machine with Docker, keeping files in any S3-compatible store.",
      },
      {
        slug: "deployment/migration",
        file: "docs/deployment/migration.md",
        label: "Move to another host",
        description:
          "Export your Davloom data from Cloudflare or Docker and import it into the other.",
      },
      {
        slug: "deployment/release",
        file: "docs/deployment/release.md",
        label: "Releases and rollback",
        description:
          "For maintainers: how a new version is tagged, published and undone if it breaks.",
      },
    ],
  },
  {
    title: "How it works",
    pages: [
      {
        slug: "architecture",
        file: "docs/architecture/overview.md",
        label: "Architecture",
        description: "How Davloom is built: its parts and how they connect.",
      },
      {
        slug: "languages",
        file: "docs/i18n.md",
        label: "Dashboard languages",
        description: "How the Dashboard chooses between English and Simplified Chinese.",
      },
    ],
  },
  {
    title: "For contributors",
    pages: [
      {
        slug: "writing",
        file: "apps/site/content/writing.md",
        label: "Writing the docs",
        description: "The blocks a page can hold: callouts, cards, tabs, steps and accordions.",
      },
      {
        slug: "writing/code",
        file: "apps/site/content/writing-code.md",
        label: "Files and code blocks",
        description:
          "File trees, and code blocks with a title, line numbers, marked lines and diffs.",
      },
      {
        slug: "writing/diagrams",
        file: "apps/site/content/writing-diagrams.md",
        label: "Diagrams and math",
        description:
          "Diagrams drawn from text (DOT), formulas (KaTeX) and a table of contents inside a page.",
      },
    ],
  },
  {
    title: "Reference",
    pages: [
      {
        slug: "api",
        file: "docs/api.md",
        label: "Management API guide",
        description:
          "The API the Dashboard uses: how to call it, download its OpenAPI document and read its error codes.",
      },
      {
        slug: "security",
        file: "docs/security.md",
        label: "Security",
        description:
          "What Davloom does to keep your files and keys safe, and the tests that check it.",
      },
    ],
  },
];

export const DOC_PAGES: readonly DocPage[] = DOC_GROUPS.flatMap((group) => group.pages);

/** The address of a page, in a language. */
export const docPath = (page: DocPage, locale: Locale = DEFAULT_LOCALE): string =>
  withLocale(page.slug === "" ? "/docs" : `/docs/${page.slug}`, locale);

/** Where the Markdown of a page is served, in a language: `/docs.md`, `/zh/docs/quickstart.md`. */
export const markdownPath = (page: DocPage, locale: Locale = DEFAULT_LOCALE): string =>
  `${docPath(page, locale)}.md`;

/** The address of a page without a language: `/docs` and `/docs/quickstart`. */
export const basePath = (page: DocPage): string => docPath(page, DEFAULT_LOCALE);

/**
 * The file that holds a page's text in a language. English is the page's own file. A Chinese file
 * has the same path below apps/site/content/zh-CN, so docs/api.md is read as
 * apps/site/content/zh-CN/docs/api.md and apps/site/content/intro.md as
 * apps/site/content/zh-CN/intro.md. The documents under docs/ stay English, as the project's rules
 * say; their translations are site content.
 */
export const contentFile = (file: string, locale: Locale): string => {
  if (locale === DEFAULT_LOCALE) return file;
  return file.startsWith("apps/site/content/")
    ? file.replace("apps/site/content/", `apps/site/content/${locale}/`)
    : `apps/site/content/${locale}/${file}`;
};

/** The page at an address below /docs: `""` and `"quickstart"` for /docs and /docs/quickstart. */
export const pageBySlug = (slug: string): DocPage | undefined =>
  DOC_PAGES.find((page) => page.slug === slug.replace(/^\/+|\/+$/g, ""));

/** Every address the site prerenders in each language, the landing page and the documentation. */
export const PRERENDERED_PATHS: readonly string[] = LOCALES.flatMap((locale) => [
  withLocale("/", locale),
  ...DOC_PAGES.map((page) => docPath(page, locale)),
]);

/** The page before and the page after one, in the order of the sidebar. */
export const neighbours = (
  page: DocPage,
): { readonly previous: DocPage | undefined; readonly next: DocPage | undefined } => {
  const index = DOC_PAGES.findIndex((candidate) => candidate.file === page.file);
  return { previous: DOC_PAGES[index - 1], next: DOC_PAGES[index + 1] };
};

/** The group a page is listed under. */
export const groupOf = (page: DocPage): DocGroup | undefined =>
  DOC_GROUPS.find((group) => group.pages.some((candidate) => candidate.file === page.file));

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

/** The anchor of a page's heading in the language being read, given its English anchor. */
export type AnchorOf = (page: DocPage, fragment: string) => string;

const SAME_ANCHOR: AnchorOf = (_page, fragment) => fragment;

/**
 * Where a link of a Markdown file goes on the site. A link to another page of the documentation
 * becomes that page's address, keeping its anchor. Any other link to a file of the repository,
 * such as a source file or CLAUDE.md, goes to that file on GitHub. Addresses with a scheme, and
 * anchors in the same page, stay as they are.
 */
export const resolveLink = (
  fromFile: string,
  href: string,
  locale: Locale = DEFAULT_LOCALE,
  anchorOf: AnchorOf = SAME_ANCHOR,
): string => {
  if (href.startsWith("#") || /^[a-z][a-z0-9+.-]*:/i.test(href) || href.startsWith("//")) {
    return href;
  }
  if (href.startsWith("/")) {
    // An address of the site stays in the language the reader is reading in.
    const [path = "", fragment] = href.split("#");
    const page = DOC_PAGES.find((candidate) => basePath(candidate) === path);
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
  const page = DOC_PAGES.find((candidate) => candidate.file === file);
  if (page !== undefined) {
    const anchor = hash === "" ? "" : `#${anchorOf(page, hash.slice(1))}`;
    return `${docPath(page, locale)}${anchor}`;
  }
  return `${REPOSITORY_URL}/blob/main/${file}${hash}`;
};

/** A heading in a Markdown file, with the anchor the renderer gives it. */
interface DocHeading {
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

/**
 * The Markdown of a file with the destination of each of its links resolved by `resolveLink`, so
 * the renderer needs no knowledge of where the file lives. Code, fenced or inline, is left alone.
 */
export const rewriteLinks = (
  fromFile: string,
  markdown: string,
  locale: Locale = DEFAULT_LOCALE,
  anchorOf: AnchorOf = SAME_ANCHOR,
): string => {
  let fence: string | undefined;
  return markdown
    .split("\n")
    .map((line) => {
      const opening = /^\s{0,3}(`{3,}|~{3,})/.exec(line)?.[1];
      if (opening !== undefined) {
        if (fence === undefined) fence = opening;
        else if (opening.startsWith(fence)) fence = undefined;
        return line;
      }
      if (fence !== undefined) return line;
      // Text outside inline code is every other piece of the line once it is split on backticks.
      return line
        .split(/(`[^`]*`)/)
        .map((piece, index) =>
          index % 2 === 1
            ? piece
            : piece.replace(
                /(\]\()([^)\s]+)((?:\s+"[^"]*")?\))/g,
                (_, open: string, href: string, close: string) =>
                  `${open}${resolveLink(fromFile, href, locale, anchorOf)}${close}`,
              ),
        )
        .join("");
    })
    .join("\n");
};

/** Where a page's file is on GitHub, for the "Edit this page" link. */
export const editUrl = (page: DocPage, locale: Locale = DEFAULT_LOCALE): string =>
  `${REPOSITORY_URL}/edit/main/${contentFile(page.file, locale)}`;

/** Where a reader reports a problem with a page: a new issue that names the page and its address. */
export const feedbackUrl = (
  page: DocPage,
  title: string,
  locale: Locale = DEFAULT_LOCALE,
): string => {
  const query = new URLSearchParams({
    title: `Docs: ${title}`,
    body: `Page: ${SITE_URL}${docPath(page, locale)}\n\nWhat is wrong or missing?\n`,
    labels: "documentation",
  });
  return `${REPOSITORY_URL}/issues/new?${query}`;
};

/** Where a reader asks an assistant about a page: it opens with a prompt that names the page. */
export const assistantUrl = (
  assistant: "claude" | "chatgpt",
  page: DocPage,
  locale: Locale = DEFAULT_LOCALE,
): string => {
  const prompt = `Read ${SITE_URL}${markdownPath(page, locale)} so I can ask questions about it.`;
  return assistant === "claude"
    ? `https://claude.ai/new?${new URLSearchParams({ q: prompt })}`
    : `https://chatgpt.com/?${new URLSearchParams({ hints: "search", q: prompt })}`;
};
