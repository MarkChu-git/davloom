import { execFileSync } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, relative, resolve } from "node:path";
import type { DocsSeo } from "../seo/seo";
import type { SitePage } from "../site/config";
import type { SiteNav } from "../site/nav";
import { pageSourceFromDisk } from "./source";

// What a site's build writes beside its prerendered pages, and what it looks up in git. Node
// modules only: a bundler config and a build script import this entry, never a page.

/** What `siteFiles` and `writeSiteFiles` take. */
export interface SiteFilesOptions<L extends string = string> {
  readonly nav: SiteNav<L>;
  readonly seo: DocsSeo;
  /** The directory the files named by the site's pages are read from: the repository's root. */
  readonly root: string;
  /** Reads a page's file; the default reads it from `root`. */
  readonly read?: (file: string) => Promise<string> | string;
}

/** Whether a file could not be read because there is none. */
const isMissing = (error: unknown): boolean =>
  error instanceof Error && "code" in error && error.code === "ENOENT";

/**
 * The files a search engine and a model read beside the pages, as `[path, text]` with the path
 * below the build's directory: the Markdown of each page in each language at the page's address
 * with `.md` added, `sitemap.xml`, `robots.txt`, `llms.txt` and `llms-full.txt`.
 */
export const siteFiles = async <L extends string>({
  nav,
  seo,
  root,
  read: readFileText = (file) => readFile(resolve(root, file), "utf8"),
}: SiteFilesOptions<L>): Promise<readonly (readonly [string, string])[]> => {
  const { LOCALES, DEFAULT_LOCALE, FALLBACK_LOCALE } = nav.locales;
  // An MDX page's Markdown is its source without its code; the MDX parser that finds the code loads
  // only for a site that has an MDX page.
  const read = async (file: string): Promise<string> => {
    // Its includes taken in and its frontmatter as its header, as the page shows them.
    const text = pageSourceFromDisk(await readFileText(file), file, root);
    if (!file.endsWith(".mdx")) return text;
    const { markdownOfMdx } = await import("./mdxMarkdown");
    return markdownOfMdx(text, file);
  };
  // A page with no translation in a language is shown in the fallback language, and so is its file.
  const shown = async (page: SitePage, locale: L): Promise<string> => {
    try {
      return await read(nav.contentFile(page.file, locale));
    } catch (error) {
      if (FALLBACK_LOCALE === null || FALLBACK_LOCALE === locale || !isMissing(error)) throw error;
      return read(nav.contentFile(page.file, FALLBACK_LOCALE));
    }
  };
  const markdown = await Promise.all(
    LOCALES.flatMap((locale) =>
      nav.pages.map(
        async (page) =>
          [nav.markdownPath(page, locale).slice(1), await shown(page, locale)] as const,
      ),
    ),
  );
  const english = new Map<string, string>(
    await Promise.all(
      nav.pages.map(
        async (page) =>
          [page.file, await read(nav.contentFile(page.file, DEFAULT_LOCALE))] as const,
      ),
    ),
  );
  return [
    ...markdown,
    ["sitemap.xml", seo.sitemapXml()],
    ["robots.txt", seo.robotsTxt()],
    ["llms.txt", seo.llmsTxt()],
    ["llms-full.txt", seo.llmsFullTxt((page) => english.get(page.file) ?? "")],
  ];
};

/**
 * Writes `siteFiles` into `outDir`, the build the pages are in, and says each one: `log` takes the
 * file's path below the working directory (it prints `[ok] <path>` by default).
 */
export const writeSiteFiles = async <L extends string>(
  options: SiteFilesOptions<L> & {
    readonly outDir: string;
    readonly log?: (path: string) => void;
  },
): Promise<void> => {
  const { outDir, log = (path) => console.log(`[ok] ${path}`) } = options;
  for (const [file, text] of await siteFiles(options)) {
    const target = resolve(outDir, file);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, text);
    log(relative(process.cwd(), target));
  }
};

/**
 * The date of the last commit of each file, as an ISO date, for "last updated". A file git does not
 * know, or a checkout with no history, has none, so a page of it shows none.
 */
export const gitFileDates = (
  root: string,
  files: readonly string[],
): Readonly<Record<string, string>> =>
  Object.fromEntries(
    files.flatMap((file) => {
      try {
        const date = execFileSync("git", ["log", "-1", "--format=%cI", "--", file], {
          cwd: root,
          encoding: "utf8",
        }).trim();
        return date === "" ? [] : [[file, date] as const];
      } catch {
        return [];
      }
    }),
  );
