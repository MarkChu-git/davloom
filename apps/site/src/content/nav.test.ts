import { existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { allSources, sourceOf, titleOf } from "./docs";
import {
  DOC_GROUPS,
  DOC_PAGES,
  PRERENDERED_PATHS,
  REPOSITORY_URL,
  docPath,
  editUrl,
  groupOf,
  headingSlug,
  headingsOf,
  neighbours,
  pageBySlug,
  resolveLink,
  rewriteLinks,
} from "./nav";

const repositoryRoot = fileURLToPath(new URL("../../../..", import.meta.url));

describe("the navigation", () => {
  it("lists each page once, with its own address", () => {
    expect(new Set(DOC_PAGES.map((page) => page.slug)).size).toBe(DOC_PAGES.length);
    expect(new Set(DOC_PAGES.map((page) => page.file)).size).toBe(DOC_PAGES.length);
    expect(new Set(PRERENDERED_PATHS).size).toBe(PRERENDERED_PATHS.length);
  });

  it.each(DOC_PAGES.map((page) => [page.file, page] as const))(
    "has the file of %s, and a title and a description",
    (file, page) => {
      expect(existsSync(join(repositoryRoot, file))).toBe(true);
      expect(titleOf(page).length).toBeGreaterThan(0);
      expect(page.label.length).toBeGreaterThan(0);
      expect(page.description.endsWith(".")).toBe(true);
    },
  );

  it("starts at /docs and prerenders the landing page and every page", () => {
    expect(docPath(DOC_PAGES[0]!)).toBe("/docs");
    expect(PRERENDERED_PATHS).toEqual([
      "/",
      ...DOC_PAGES.map((page) => docPath(page)),
      "/zh",
      ...DOC_PAGES.map((page) => docPath(page, "zh-CN")),
    ]);
  });

  it.each([
    ["", "Introduction"],
    ["quickstart", "Setup guide"],
    ["/deployment/docker/", "Docker"],
    ["architecture", "Architecture"],
  ])("finds the page at %j", (slug, label) => {
    expect(pageBySlug(slug)?.label).toBe(label);
  });

  it.each(["nope", "deployment", "deployment/nope", "quickstart/extra"])(
    "finds no page at %j",
    (slug) => {
      expect(pageBySlug(slug)).toBeUndefined();
    },
  );

  it("chains the pages in the order of the sidebar", () => {
    expect(neighbours(DOC_PAGES[0]!).previous).toBeUndefined();
    expect(neighbours(DOC_PAGES.at(-1)!).next).toBeUndefined();
    for (const [index, page] of DOC_PAGES.entries()) {
      expect(neighbours(page).previous).toBe(DOC_PAGES[index - 1]);
      expect(neighbours(page).next).toBe(DOC_PAGES[index + 1]);
    }
  });

  it("finds a page by its file, not by the object, since the router hands the browser a copy", () => {
    for (const page of DOC_PAGES) {
      const copy = structuredClone(page);
      expect(groupOf(copy)).toBe(DOC_GROUPS.find((group) => group.pages.includes(page)));
      expect(neighbours(copy)).toEqual(neighbours(page));
    }
  });

  it("reads no page that has no file", () => {
    expect(() => sourceOf({ ...DOC_PAGES[0]!, file: "docs/no-such-file.md" })).toThrow(
      "The documentation has no file docs/no-such-file.md",
    );
  });

  it("points each page's edit link at its file", () => {
    expect(editUrl(DOC_PAGES[1]!)).toBe(
      `${REPOSITORY_URL}/edit/main/apps/site/content/quickstart.md`,
    );
  });
});

describe("resolveLink", () => {
  const cases: readonly (readonly [string, string, string])[] = [
    // Another page of the documentation: its address, with the anchor.
    ["docs/deployment/docker.md", "cloudflare.md", "/docs/deployment/cloudflare"],
    [
      "docs/deployment/docker.md",
      "cloudflare.md#deploy-by-hand",
      "/docs/deployment/cloudflare#deploy-by-hand",
    ],
    ["docs/deployment/docker.md", "../security.md", "/docs/security"],
    ["docs/deployment/docker.md", "./migration.md", "/docs/deployment/migration"],
    [
      "docs/architecture/overview.md",
      "../deployment/cloudflare.md#limits",
      "/docs/deployment/cloudflare#limits",
    ],
    // A file that is not a page goes to GitHub.
    [
      "docs/api.md",
      "../packages/schema/src/index.ts",
      `${REPOSITORY_URL}/blob/main/packages/schema/src/index.ts`,
    ],
    [
      "docs/deployment/docker.md",
      "../../CLAUDE.md#commands",
      `${REPOSITORY_URL}/blob/main/CLAUDE.md#commands`,
    ],
    ["docs/ci.md", "deployment/docker.md", "/docs/deployment/docker"],
    // What needs no change.
    ["docs/api.md", "#getting-the-openapi-document", "#getting-the-openapi-document"],
    ["docs/api.md", "https://example.com/a.md", "https://example.com/a.md"],
    ["docs/api.md", "mailto:someone@example.com", "mailto:someone@example.com"],
    ["docs/api.md", "//cdn.example.com/x", "//cdn.example.com/x"],
    ["docs/api.md", "/docs/quickstart", "/docs/quickstart"],
    // A path that climbs out of the repository is left alone.
    ["docs/api.md", "../../../etc/passwd", "../../../etc/passwd"],
  ];

  it.each(cases)("%s: %s becomes %s", (from, href, expected) => {
    expect(resolveLink(from, href)).toBe(expected);
  });

  it("is idempotent: a resolved link resolves to itself", () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...DOC_PAGES.map((page) => page.file)),
        fc.constantFrom(
          "cloudflare.md",
          "../api.md#x",
          "docker.md#a-b",
          "#top",
          "https://x.test/y",
          "src/a.ts",
        ),
        (from, href) => {
          const once = resolveLink(from, href);
          expect(resolveLink(from, once)).toBe(once);
        },
      ),
    );
  });
});

describe("headingSlug and headingsOf", () => {
  it.each([
    ["Deploy with the button", "deploy-with-the-button"],
    ["Limits of the Free plan", "limits-of-the-free-plan"],
    ["`wrangler.jsonc` and D1", "wrangler-jsonc-and-d1"],
    ["What's new?", "whats-new"],
    ["  Spaces   inside  ", "spaces-inside"],
    ["Cloudflare Workers, by hand", "cloudflare-workers-by-hand"],
    ["简体中文 Chinese", "chinese"],
    ["简体中文", ""],
  ])("makes the anchor of %j", (text, slug) => {
    expect(headingSlug(text)).toBe(slug);
  });

  it("never makes an anchor with whitespace or upper case", () => {
    fc.assert(
      fc.property(fc.string(), (text) => {
        const slug = headingSlug(text);
        expect(slug).toBe(slug.toLowerCase());
        expect(/\s/.test(slug)).toBe(false);
      }),
    );
  });

  it("reads the headings outside code fences and numbers a repeated anchor", () => {
    const markdown = [
      "# Title",
      "```bash",
      "# not a heading",
      "```",
      "## Setup",
      "text",
      "~~~",
      "## also not",
      "~~~",
      "## Setup",
      "### [Link](x.md) heading ###",
    ].join("\n");
    expect(headingsOf(markdown)).toEqual([
      { id: "title", text: "Title", level: 1, line: 0 },
      { id: "setup", text: "Setup", level: 2, line: 4 },
      { id: "setup-1", text: "Setup", level: 2, line: 9 },
      { id: "link-heading", text: "Link heading", level: 3, line: 10 },
    ]);
  });

  it("ignores a fence that a shorter fence cannot close", () => {
    expect(headingsOf("````\n```\n## inside\n````\n## outside")).toEqual([
      { id: "outside", text: "outside", level: 2, line: 4 },
    ]);
  });
});

describe("rewriteLinks", () => {
  it("resolves link destinations outside code, keeping titles and the rest of the line", () => {
    const markdown = [
      'See [Docker](docker.md#x "The Docker page") and `[a](docker.md)` and [b](../security.md).',
      "```md",
      "[c](docker.md)",
      "```",
    ].join("\n");
    expect(rewriteLinks("docs/deployment/cloudflare.md", markdown)).toBe(
      [
        'See [Docker](/docs/deployment/docker#x "The Docker page") and `[a](docker.md)` and [b](/docs/security).',
        "```md",
        "[c](docker.md)",
        "```",
      ].join("\n"),
    );
  });

  it("is idempotent", () => {
    for (const [page, markdown] of allSources()) {
      const once = rewriteLinks(page.file, markdown);
      expect(rewriteLinks(page.file, once)).toBe(once);
    }
  });
});

describe("the documentation's own links", () => {
  const links = allSources().flatMap(([page, markdown]) => {
    let fence: string | undefined;
    return markdown.split("\n").flatMap((line) => {
      const opening = /^\s{0,3}(`{3,}|~{3,})/.exec(line)?.[1];
      if (opening !== undefined) {
        fence = fence === undefined ? opening : opening.startsWith(fence) ? undefined : fence;
        return [];
      }
      if (fence !== undefined) return [];
      return [...line.replace(/`[^`]*`/g, "").matchAll(/\]\(([^)\s]+)/g)].map(
        (match) => [page.file, match[1] ?? ""] as const,
      );
    });
  });

  it("finds links to check", () => {
    expect(links.length).toBeGreaterThan(10);
  });

  it.each(links)("%s: a link to %s goes somewhere that exists", (from, href) => {
    const target = resolveLink(from, href);
    if (/^[a-z][a-z0-9+.-]*:/i.test(target) || target.startsWith("//")) return;
    if (target.startsWith("#")) {
      const page = DOC_PAGES.find((candidate) => candidate.file === from)!;
      expect(headingsOf(sourceOf(page)).map((heading) => heading.id)).toContain(target.slice(1));
      return;
    }
    if (target.startsWith("/docs")) {
      const [path, anchor] = target.split("#");
      const page = pageBySlug((path ?? "").replace(/^\/docs\/?/, ""));
      expect(page, `${target} names no page`).toBeDefined();
      if (anchor !== undefined && page !== undefined) {
        expect(headingsOf(sourceOf(page)).map((heading) => heading.id)).toContain(anchor);
      }
      return;
    }
    const file = target.slice(`${REPOSITORY_URL}/blob/main/`.length).split("#")[0] ?? "";
    expect(existsSync(join(repositoryRoot, file)), `${file} is not in the repository`).toBe(true);
  });
});
