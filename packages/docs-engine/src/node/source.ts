import { readFileSync, realpathSync, statSync } from "node:fs";
import { isAbsolute, relative, resolve, sep } from "node:path";
import { withFrontmatter } from "../markdown/frontmatter";
import { stepHeadings } from "../markdown/stepHeadings";
import { expandIncludes } from "../markdown/include";
import { checkPlainInMdx } from "./plainInMdxCheck";

// A page's text as the build reads it from disk: its includes taken in from the files beside it and
// its frontmatter written as its header, as `createDocsContent` does for the text a host gives it.
// What an MDX page compiles from and what its Markdown, the `.md` files and llms-full.txt hold.

/** Whether `path` is `root` or inside it, both real paths. */
const isInside = (root: string, path: string): boolean => {
  const way = relative(root, path);
  return way === "" || (way !== ".." && !way.startsWith(`..${sep}`) && !isAbsolute(way));
};

/**
 * Reads the files includes name, only inside `root`: a path that leaves it, by `..` or by a
 * symbolic link, stops the build, and so does a path that is no plain file (a folder, a device such
 * as `/dev/zero`), which could never end. A missing file is `undefined`, which the include reports.
 */
const readerInside =
  (root: string, watch?: (file: string) => void) =>
  (path: string): string | undefined => {
    const realRoot = realpathSync(root);
    let real: string;
    try {
      real = realpathSync(path);
    } catch {
      // A file that is not there may still not name a place outside: say so before "missing".
      if (!isInside(realRoot, resolve(path))) throw outside(path, root);
      return undefined;
    }
    if (!isInside(realRoot, real)) throw outside(path, root);
    if (!statSync(real).isFile()) {
      throw new Error(`cannot include ${path}: it is not a file`);
    }
    watch?.(path);
    return readFileSync(real, "utf8");
  };

const outside = (path: string, root: string): Error =>
  new Error(`cannot include ${path}: it is outside ${root}, the folder includes may read from`);

/**
 * The text of the page at `path` (absolute, or from `root`), given the text read from it. `root` is
 * the one folder of the site's files: an include marked `cwd` resolves its path from it, and no
 * include reads a file outside it. `watch` is told each file an include reads, so a dev server
 * reloads the page when one changes.
 */
export const pageSourceFromDisk = (
  source: string,
  path: string,
  root: string,
  watch?: (file: string) => void,
): string => {
  const text = withFrontmatter(
    expandIncludes(source, resolve(root, path), {
      read: readerInside(resolve(root), watch),
      root: resolve(root),
      checkPlainInMdx,
    }),
  );
  // A Markdown page's steps written as headings are its `:::steps` from here on, so its outline,
  // anchors, search and Markdown file read the titles without their tags. An MDX page writes
  // `<Steps>`.
  return path.endsWith(".md") ? stepHeadings(text) : text;
};
