import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { pageSourceFromDisk } from "./source";

const made: string[] = [];
const scratch = () => {
  const dir = mkdtempSync(join(tmpdir(), "docs-engine-source-"));
  made.push(dir);
  return dir;
};
afterEach(() => {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
});

/** A site folder with a page folder, a shared file, and a secret next to the site. */
const site = () => {
  const outer = scratch();
  const root = join(outer, "site");
  mkdirSync(join(root, "content", "_includes"), { recursive: true });
  mkdirSync(join(root, "shared"));
  writeFileSync(join(root, "content", "_includes", "note.md"), "A note.\n");
  writeFileSync(join(root, "shared", "root.md"), "From the root.\n");
  writeFileSync(join(outer, "secret.txt"), "secret\n");
  return { outer, root };
};

describe("pageSourceFromDisk", () => {
  it("takes in the files a page includes and writes its frontmatter as its header", () => {
    const { root } = site();
    const page =
      "---\ntitle: Page\n---\n::include[./_includes/note.md]\n\n::include[shared/root.md]{cwd}";
    const watch = vi.fn();
    expect(pageSourceFromDisk(page, "content/page.md", root, watch)).toBe(
      "# Page\n\n\nA note.\n\nFrom the root.",
    );
    expect(watch).toHaveBeenCalledWith(join(root, "content", "_includes", "note.md"));
  });

  it("makes the steps a Markdown page writes as headings, and leaves an MDX page's alone", () => {
    const { root } = site();
    const page = "## 1. Install\n\nRun it.\n\n## 2. Sign in";
    expect(pageSourceFromDisk(page, "content/page.md", root)).toBe(
      "\n:::steps\n\n## Install\n\nRun it.\n\n## Sign in\n\n:::\n",
    );
    expect(pageSourceFromDisk(page, "content/page.mdx", root)).toBe(page);
  });

  it("resolves a cwd include from the root it is given, not from the working directory", () => {
    const { root } = site();
    expect(process.cwd()).not.toBe(root);
    expect(pageSourceFromDisk("::include[shared/root.md]{cwd}", "content/page.md", root)).toBe(
      "From the root.",
    );
    // An absolute path is a path below the root too.
    expect(() => pageSourceFromDisk("::include[/etc/passwd]{cwd}", "page.md", root)).toThrow(
      `there is no file ${join(root, "etc", "passwd")}`,
    );
  });

  it("stops at a file it cannot read", () => {
    const { root } = site();
    expect(() => pageSourceFromDisk("::include[./none.md]", "page.md", root)).toThrow(
      "there is no file",
    );
  });

  it.each([
    ["a path that climbs out", "::include[../secret.txt]"],
    ["a cwd path that climbs out", "::include[../secret.txt]{cwd}"],
    ["a missing file outside", "::include[../none.txt]"],
    ["a path far above", "::include[../../../../../../../../etc/passwd]"],
  ])("refuses %s of the root, naming the page", (_name, source) => {
    const { root } = site();
    expect(() => pageSourceFromDisk(source, "page.md", root)).toThrow(
      /page\.md: .*it is outside .*the folder includes may read from/,
    );
  });

  it("refuses a link inside the root that leads outside it", () => {
    const { outer, root } = site();
    symlinkSync(join(outer, "secret.txt"), join(root, "link.txt"));
    expect(() => pageSourceFromDisk("::include[./link.txt]", "page.md", root)).toThrow(
      "it is outside",
    );
  });

  it("follows a link that stays inside the root", () => {
    const { root } = site();
    symlinkSync(join(root, "shared", "root.md"), join(root, "inner.md"));
    expect(pageSourceFromDisk("::include[./inner.md]", "page.md", root)).toBe("From the root.");
  });

  it("refuses what is no plain file, a folder or a device, so a build cannot hang", () => {
    const { root } = site();
    expect(() => pageSourceFromDisk("::include[./shared]{lang=text}", "page.md", root)).toThrow(
      "it is not a file",
    );
    symlinkSync("/dev/zero", join(root, "zero"));
    // A link to a device leaves the root: refused before anything is read.
    expect(() => pageSourceFromDisk("::include[./zero]", "page.md", root)).toThrow(
      /outside|not a file/,
    );
  });

  it("refuses a device in a root that holds it", () => {
    expect(() => pageSourceFromDisk("::include[./zero]", "/dev/page.md", "/dev")).toThrow(
      "it is not a file",
    );
  });
});
