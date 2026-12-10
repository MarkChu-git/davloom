import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { withFrontmatter } from "../markdown/frontmatter";
import { expandIncludes } from "../markdown/include";

// A page's text as the build reads it from disk: its includes taken in from the files beside it and
// its frontmatter written as its header, as `createDocsContent` does for the text a host gives it.
// What an MDX page compiles from and what its Markdown, the `.md` files and llms-full.txt hold.

/** A file's text, or `undefined` when it cannot be read. */
const readText = (path: string): string | undefined => {
  try {
    return readFileSync(path, "utf8");
  } catch {
    return undefined;
  }
};

/**
 * The text of the page at `path` (absolute, or from `root`), given the text read from it. `root`,
 * the working directory by default, is where an include marked `cwd` resolves its path from.
 * `watch` is told each file an include reads, so a dev server reloads the page when one changes.
 */
export const pageSourceFromDisk = (
  source: string,
  path: string,
  root = process.cwd(),
  watch?: (file: string) => void,
): string =>
  withFrontmatter(
    expandIncludes(source, resolve(root, path), {
      read: (file) => {
        watch?.(file);
        return readText(file);
      },
      root: resolve(root),
    }),
  );
