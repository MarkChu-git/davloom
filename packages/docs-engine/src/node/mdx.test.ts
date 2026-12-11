import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { docsPageMeta } from "../content/meta";
import { compileMdx, docsMdx, readId } from "./mdx";

const made: string[] = [];
const scratch = (name: string, text: string): string => {
  const dir = mkdtempSync(join(tmpdir(), "docs-engine-mdx-"));
  made.push(dir);
  const file = join(dir, name);
  writeFileSync(file, text);
  return file;
};
afterEach(() => {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
});

const PAGE = 'import A from "./a";\n\n# Title\n\n<Callout>\n\nText.\n\n</Callout>\n';

describe("readId", () => {
  it.each([
    ["/a/page.mdx", { path: "/a/page.mdx", markdown: false, meta: false, query: false }],
    ["/a/page.mdx?markdown", { path: "/a/page.mdx", markdown: true, meta: false, query: true }],
    [
      "/a/page.mdx?markdown&import",
      { path: "/a/page.mdx", markdown: true, meta: false, query: true },
    ],
    ["/a/page.mdx?raw", { path: "/a/page.mdx", markdown: false, meta: false, query: true }],
    ["/a/page.md?markdown", { path: "/a/page.md", markdown: true, meta: false, query: true }],
    ["/a/page.md?docmeta", { path: "/a/page.md", markdown: false, meta: true, query: true }],
  ])("reads %s", (id, expected) => {
    expect(readId(id)).toEqual(expected);
  });
});

describe("compileMdx", () => {
  it("makes a module whose page takes its components from its props, and imports React", async () => {
    const code = await compileMdx(PAGE, "/a/page.mdx");
    expect(code.startsWith('import "react";\n')).toBe(true);
    expect(code).toContain('import A from "./a"');
    expect(code).toContain("props.components");
    expect(code).toContain("DocsMdxBody");
    expect(code).not.toContain("useMDXComponents");
  });

  it("imports its components from a provider when the host names one", async () => {
    const code = await compileMdx(PAGE, "/a/page.mdx", { providerImportSource: "#components" });
    expect(code).toContain('import {useMDXComponents as _provideComponents} from "#components"');
  });

  const fence = "```";
  it.each([
    [
      "a code fence as a component's first child",
      `<Callout>\n  ${fence}sh\n  # install\n  ${fence}\n</Callout>`,
    ],
    [
      "a code fence as a component's last child",
      `<Callout>\n  Text.\n\n  ${fence}sh\n  # install\n  ${fence}\n</Callout>`,
    ],
    [
      "a code fence in nested components",
      `<Tabs>\n  <Tab>\n    ${fence}sh\n    # x\n    ${fence}\n  </Tab>\n</Tabs>`,
    ],
    [
      "a code fence of four spaces in a component",
      `<Tab>\n    ${fence}sh\n# comment\n    ${fence}\n</Tab>`,
    ],
  ])("compiles a page with %s, and anchors the heading after it", async (_, component) => {
    const code = await compileMdx(`${component}\n\n## After\n`, "/a/page.mdx");
    expect(code).toMatch(/## After (?:\\u2063|⁣)after(?:\\u2063|⁣)/);
    expect(code).not.toMatch(/(?:\\u2063|⁣)(?:install|comment|x)(?:\\u2063|⁣)/);
  });

  it("runs the host's remark plugins before its own", async () => {
    const seen: string[] = [];
    await compileMdx(PAGE, "/a/page.mdx", {
      remarkPlugins: [
        () => (tree: { children: { type: string }[] }) => {
          seen.push(...tree.children.map((node) => node.type));
        },
      ],
    });
    expect(seen).toEqual(["mdxjsEsm", "heading", "mdxJsxFlowElement"]);
  });
});

describe("docsMdx", () => {
  const plugin = docsMdx({ root: tmpdir() });

  it("runs before Vite's own plugins", () => {
    expect(plugin).toMatchObject({ name: "davloom-docs-mdx", enforce: "pre" });
  });

  it("loads the Markdown of an MDX file for ?markdown, and watches the file", async () => {
    const file = scratch("page.mdx", PAGE);
    const addWatchFile = vi.fn();
    const code = await plugin.load.call({ addWatchFile }, `${file}?markdown`);
    expect(code).toBe(
      `export default ${JSON.stringify("# Title\n\n<Callout>\n\nText.\n\n</Callout>\n")};\n`,
    );
    expect(addWatchFile).toHaveBeenCalledWith(file);
  });

  it("loads it where Vite gives the hook no context", async () => {
    const file = scratch("page.mdx", "# Title\n");
    await expect(plugin.load.call(undefined, `${file}?markdown`)).resolves.toContain("# Title");
  });

  it("loads a Markdown file for ?markdown with its includes taken in and its frontmatter as its header", async () => {
    const file = scratch("page.md", "---\ntitle: Page\n---\n::include[./note.md]\n");
    writeFileSync(join(dirname(file), "note.md"), "A note.\n");
    const addWatchFile = vi.fn();
    const code = await plugin.load.call({ addWatchFile }, `${file}?markdown`);
    expect(code).toBe(`export default ${JSON.stringify("# Page\n\n\nA note.\n")};\n`);
    expect(addWatchFile).toHaveBeenCalledWith(file);
    expect(addWatchFile).toHaveBeenCalledWith(join(dirname(file), "note.md"));
  });

  it.each(["page.md", "page.mdx"])(
    "loads what a page knows of %s for ?docmeta, from the Markdown ?markdown gives",
    async (name) => {
      const file = scratch(name, "# Title\n\n## Part\n\nSee [the guide](./guide.md).\n");
      const markdown = await plugin.load.call(undefined, `${file}?markdown`);
      const text: unknown = JSON.parse(markdown?.slice("export default ".length, -2) ?? "null");
      if (typeof text !== "string") throw new Error("The plugin gave no Markdown");
      const meta = await plugin.load.call(undefined, `${file}?docmeta`);
      expect(meta).toBe(`export default ${JSON.stringify(docsPageMeta(text))};\n`);
      expect(docsPageMeta(text)).toEqual({
        title: "Title",
        anchors: [["title"], ["part"]],
        links: ["./guide.md"],
      });
    },
  );

  it("compiles an MDX page with its includes taken in, and watches the files they read", async () => {
    const file = scratch("page.mdx", "# Title\n\n<include>./note.md</include>\n");
    writeFileSync(join(dirname(file), "note.md"), "A note.\n");
    const addWatchFile = vi.fn();
    const result = await plugin.transform.call(
      { addWatchFile },
      "# Title\n\n<include>./note.md</include>\n",
      file,
    );
    expect(result?.code).toContain("A note.");
    expect(addWatchFile).toHaveBeenCalledWith(join(dirname(file), "note.md"));
    // A context without a usable addWatchFile, or none at all, still compiles.
    for (const context of [{ addWatchFile: "no" }, null, undefined]) {
      await expect(
        plugin.transform.call(context, "<include>./note.md</include>\n", file),
      ).resolves.toMatchObject({ map: null });
    }
  });

  it("shows a frontmatter title and description with MDX in them as text, in .mdx and in .md", async () => {
    const source = "---\ntitle: Using <Tabs>\ndescription: Pass {props} & more.\n---\nBody.\n";
    const file = scratch("page.mdx", source);
    const page = await plugin.transform.call(undefined, source, file);
    // The text reaches the page's Markdown escaped, never as a component or an expression.
    expect(page?.code).toContain("# Using \\\\<Tabs\\\\>");
    expect(page?.code).toContain("Pass \\\\{props\\\\} \\\\& more.");
    expect(page?.code).not.toMatch(/\bTabs\b(?!\\)/);
    const markdown = scratch("page.md", source);
    const loaded = await plugin.load.call(undefined, `${markdown}?markdown`);
    expect(loaded).toContain("# Using \\\\<Tabs\\\\>");
  });

  it("resolves a cwd include from the root it is given, and reads nothing outside it", async () => {
    const page = scratch("page.md", "::include[shared/x.md]{cwd}\n");
    const root = dirname(page);
    mkdirSync(join(root, "shared"));
    writeFileSync(join(root, "shared", "x.md"), "Shared.\n");
    const rooted = docsMdx({ root });
    await expect(rooted.load.call(undefined, `${page}?markdown`)).resolves.toContain("Shared.");
    const outside = scratch("other.md", "::include[../../etc/passwd]\n");
    await expect(rooted.load.call(undefined, `${outside}?markdown`)).rejects.toThrow("outside");
  });

  it("compiles a Markdown file included into an MDX page as Markdown, its braces and tags as text", async () => {
    const page = "# Title\n\n<include>./note.md</include>\n";
    const file = scratch("page.mdx", page);
    writeFileSync(
      join(dirname(file), "note.md"),
      "A {broken expression, {1+1}, <b>bold</b> and <Tabs>.\n\n`{code}`\n",
    );
    const code = (await plugin.transform.call(undefined, page, file))?.code ?? "";
    // The text reaches the page's Markdown escaped, never as an expression or a component.
    expect(code).toContain(
      "A \\\\{broken expression, \\\\{1+1\\\\}, \\\\<b>bold\\\\</b> and \\\\<Tabs>.",
    );
    expect(code).toContain("`{code}`");
    expect(code).not.toContain("_components.b");
    expect(code).not.toMatch(/\b1 ?\+ ?1\b(?!\\)/);
  });

  it("stops the build, naming the page, the included file and its line, where Markdown cannot mean the same in MDX", async () => {
    const page = "# Title\n\n<include>./note.md</include>\n";
    const file = scratch("page.mdx", page);
    writeFileSync(
      join(dirname(file), "note.md"),
      "---\ntitle: Note\n---\nFine.\n\nPay $x^{2}$ now.\n",
    );
    await expect(plugin.transform.call(undefined, page, file)).rejects.toThrow(
      `${file}: cannot include ./note.md: line 6 of ${join(dirname(file), "note.md")}: a formula`,
    );
  });

  it.each(["/a/page.mdx", "/a/page.txt?markdown", "/a/page.md?raw", "/a/page.mdx?raw"])(
    "leaves %s to the other plugins when loading",
    async (id) => {
      await expect(plugin.load.call(undefined, id)).resolves.toBeNull();
    },
  );

  it("compiles an MDX file into its page", async () => {
    const result = await plugin.transform(PAGE, "/a/page.mdx");
    expect(result?.code).toBe(await compileMdx(PAGE, "/a/page.mdx"));
    expect(result?.map).toBeNull();
  });

  it.each(["/a/page.md", "/a/page.mdx?markdown", "/a/page.tsx"])(
    "leaves %s to the other plugins when transforming",
    async (id) => {
      await expect(plugin.transform("x", id)).resolves.toBeNull();
    },
  );

  it("stops the build on a file that is not valid MDX", async () => {
    await expect(plugin.transform("<Callout>\n", "/a/broken.mdx")).rejects.toThrow();
  });
});
