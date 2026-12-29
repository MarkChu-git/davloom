import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { createSeo } from "../seo/seo";
import { defineDocsSite } from "../site/config";
import { TINY_SOURCES, tinyNav, tinySeo, tinySite, type TinyLocale } from "../site/fixture";
import { createSiteNav } from "../site/nav";
import { gitFileDates, siteFiles, writeSiteFiles } from "./files";

const made: string[] = [];
const scratch = () => {
  const dir = mkdtempSync(join(tmpdir(), "docs-engine-"));
  made.push(dir);
  return dir;
};
afterEach(() => {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
});

const read = (file: string) => TINY_SOURCES[file] ?? "";

describe("siteFiles", () => {
  it("is the Markdown of each page in each language, then the files for crawlers and models", async () => {
    const files = await siteFiles({ nav: tinyNav, seo: tinySeo, root: "/unused", read });
    expect(files.map(([path]) => path)).toEqual([
      "docs.md",
      "docs/install.md",
      "docs/guide/usage.md",
      "docs/guide/config.md",
      "docs/faq.md",
      "pt/docs.md",
      "pt/docs/install.md",
      "pt/docs/guide/usage.md",
      "pt/docs/guide/config.md",
      "pt/docs/faq.md",
      "sitemap.xml",
      "robots.txt",
      "llms.txt",
      "llms-full.txt",
    ]);
    const byPath = new Map(files);
    expect(byPath.get("pt/docs/guide/usage.md")).toBe(TINY_SOURCES["content/pt-BR/docs/usage.md"]);
    expect(byPath.get("docs/install.md")).toBe(TINY_SOURCES["content/install.md"]);
    expect(byPath.get("sitemap.xml")).toBe(tinySeo.sitemapXml());
    expect(byPath.get("robots.txt")).toBe(tinySeo.robotsTxt());
    expect(byPath.get("llms.txt")).toBe(tinySeo.llmsTxt());
    expect(byPath.get("llms-full.txt")).toBe(
      tinySeo.llmsFullTxt((page) => TINY_SOURCES[page.file] ?? ""),
    );
  });

  it("gives a page with no translation the Markdown it is shown in, the fallback language's", async () => {
    const missing = "content/pt-BR/docs/usage.md";
    const partly = (file: string): string => {
      if (file === missing) throw Object.assign(new Error(`no ${file}`), { code: "ENOENT" });
      return read(file);
    };
    const options = { nav: tinyNav, seo: tinySeo, root: "/unused" };
    const files = new Map(await siteFiles({ ...options, read: partly }));
    expect(files.get("pt/docs/guide/usage.md")).toBe(files.get("docs/guide/usage.md"));
    expect(files.get("pt/docs/faq.md")).toBe(TINY_SOURCES["content/pt-BR/faq.md"]);

    // A file that is there and cannot be read stops the build, and so does one with no fallback.
    const broken = (file: string): string => {
      if (file === missing) throw new Error("no permission");
      return read(file);
    };
    await expect(siteFiles({ ...options, read: broken })).rejects.toThrow("no permission");
    const strict = createSiteNav(
      defineDocsSite<TinyLocale>({
        ...tinySite,
        languages: { ...tinySite.languages, fallback: null },
      }),
    );
    await expect(siteFiles({ ...options, nav: strict, read: partly })).rejects.toThrow(missing);
  });

  it("writes an MDX page's Markdown, its source without its code, in each language", async () => {
    const site = defineDocsSite<TinyLocale>({
      ...tinySite,
      groups: [
        {
          title: "Start",
          pages: [{ slug: "", file: "content/index.mdx", label: "Home", description: "Home." }],
        },
      ],
    });
    const nav = createSiteNav(site);
    const seo = createSeo(nav, { summary: "s", full: { title: "t", note: "n" } });
    const sources: Record<string, string> = {
      "content/index.mdx": 'import A from "./a";\n\n# Home\n\n<A />\n',
      "content/pt-BR/index.mdx": "export const b = 1;\n\n# Início\n\n{/* nota */}\n\nTexto.\n",
    };
    const files = new Map(
      await siteFiles({ nav, seo, root: "/unused", read: (file) => sources[file] ?? "" }),
    );
    expect(files.get("docs.md")).toBe("# Home\n\n<A />\n");
    expect(files.get("pt/docs.md")).toBe("# Início\n\n\nTexto.\n");
    expect(files.get("llms-full.txt")).toContain("# Home\n\n<A />");
    expect(files.get("llms-full.txt")).not.toContain("import A");
  });

  it("reads the files from the root by default, and fails for one that is not there", async () => {
    const root = scratch();
    await expect(siteFiles({ nav: tinyNav, seo: tinySeo, root })).rejects.toThrow(/ENOENT/);
  });
});

describe("writeSiteFiles", () => {
  it("writes each file below the directory, making the directories, and says each one", async () => {
    const outDir = join(scratch(), "dist", "client");
    const said: string[] = [];
    await writeSiteFiles({
      nav: tinyNav,
      seo: tinySeo,
      root: "/unused",
      read,
      outDir,
      log: (path) => said.push(path),
    });
    expect(readFileSync(join(outDir, "pt/docs/faq.md"), "utf8")).toBe(
      TINY_SOURCES["content/pt-BR/faq.md"],
    );
    expect(readFileSync(join(outDir, "robots.txt"), "utf8")).toBe(tinySeo.robotsTxt());
    expect(said).toHaveLength(14);
    expect(said.every((path) => path.endsWith(".md") || /\.(?:xml|txt)$/.test(path))).toBe(true);
  });

  it("writes from files on disk, and prints `[ok] <path>` by default", async () => {
    const root = scratch();
    const outDir = join(scratch(), "out");
    for (const [file, text] of Object.entries(TINY_SOURCES)) {
      const target = join(root, file);
      mkdirSync(resolve(target, ".."), { recursive: true });
      writeFileSync(target, text);
    }
    const lines: string[] = [];
    const log = console.log;
    console.log = (line: string) => lines.push(line);
    try {
      await writeSiteFiles({ nav: tinyNav, seo: tinySeo, root, outDir });
    } finally {
      console.log = log;
    }
    expect(lines).toHaveLength(14);
    expect(lines.every((line) => line.startsWith("[ok] "))).toBe(true);
    expect(readFileSync(join(outDir, "docs/guide/config.md"), "utf8")).toBe(
      TINY_SOURCES["docs/config.md"],
    );
  });
});

describe("gitFileDates", () => {
  const repository = fileURLToPath(new URL("../../../..", import.meta.url));

  it("gives the date of the last commit of a file git knows, and nothing for one it does not", () => {
    const dates = gitFileDates(repository, [
      "packages/docs-engine/package.json",
      "no/such/file.md",
    ]);
    expect(Object.keys(dates)).toEqual(["packages/docs-engine/package.json"]);
    expect(dates["packages/docs-engine/package.json"]).toMatch(
      /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:Z|[+-]\d\d:\d\d)$/,
    );
  });

  it("gives nothing outside a repository, or in a directory that is not there", () => {
    expect(gitFileDates(scratch(), ["a.md"])).toEqual({});
    expect(gitFileDates("/no/such/directory", ["a.md"])).toEqual({});
  });
});
