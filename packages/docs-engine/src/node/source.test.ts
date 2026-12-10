import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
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

describe("pageSourceFromDisk", () => {
  it("takes in the files a page includes and writes its frontmatter as its header", () => {
    const root = scratch();
    mkdirSync(join(root, "content", "_includes"), { recursive: true });
    mkdirSync(join(root, "shared"));
    writeFileSync(join(root, "content", "_includes", "note.md"), "A note.\n");
    writeFileSync(join(root, "shared", "root.md"), "From the root.\n");
    const page =
      "---\ntitle: Page\n---\n::include[./_includes/note.md]\n\n::include[shared/root.md]{cwd}";
    expect(pageSourceFromDisk(page, "content/page.md", root)).toBe(
      "# Page\n\n\nA note.\n\nFrom the root.",
    );
  });

  it("reads from the working directory by default", () => {
    expect(pageSourceFromDisk("Text", "page.md")).toBe("Text");
  });

  it("stops at a file it cannot read", () => {
    const root = scratch();
    expect(() => pageSourceFromDisk("::include[./none.md]", "page.md", root)).toThrow(
      "there is no file",
    );
  });
});
