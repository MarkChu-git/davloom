import { readFileSync } from "node:fs";
import { mermaidSources } from "@davloom/docs-engine/build";
import { hasMermaid } from "@davloom/docs-engine/mermaid";
import { describe, expect, it } from "vitest";
import { LOCALES } from "../i18n/locale";
import { allSources, loadAllSources, sourceOf } from "./docs";
import { mermaidHost, siteMermaid } from "./mermaid";
import { MERMAID_SETTINGS, MERMAID_TOKENS } from "./mermaidSettings";
import { pageBySlug } from "./nav";
import { buildIndex } from "./search";
import { llmsFullTxt } from "./seo";

// The pages' text loads when a page shows it; these read every page's.
await loadAllSources();

const css = readFileSync(new URL("../theme/site.css", import.meta.url), "utf8");

/** The light and the dark value of a token of the theme, `--name: light-dark(a, b);`. */
const tokenOf = (name: string): [string, string] => {
  const start = css.indexOf(`${name}: light-dark(`);
  if (start === -1) throw new Error(`${name} is not in site.css`);
  const from = start + name.length + ": light-dark(".length;
  const values = css.slice(from, css.indexOf(")", from)).split(",");
  return [values[0]?.trim().toLowerCase() ?? "", values[1]?.trim().toLowerCase() ?? ""];
};

describe("the colors and font of the site's Mermaid diagrams", () => {
  const keys = ["background", "surface", "muted", "text", "line", "border"] as const;

  it("name a token for each color of a palette", () => {
    expect(Object.keys(MERMAID_TOKENS).toSorted()).toEqual([...keys].toSorted());
  });

  it.each(keys)("draw %s in its token of the theme", (key) => {
    expect([MERMAID_SETTINGS.palettes.light[key], MERMAID_SETTINGS.palettes.dark[key]]).toEqual(
      tokenOf(MERMAID_TOKENS[key]),
    );
  });

  it("are the body font of the pages", () => {
    const body = css.slice(css.indexOf("--font-family-body:") + "--font-family-body:".length);
    expect(body.trim().startsWith(MERMAID_SETTINGS.fontFamily.replace(", sans-serif", ""))).toBe(
      true,
    );
  });
});

describe("the site's Mermaid", () => {
  it("loads the diagrams the build drew and the runtime, each on demand", async () => {
    expect(await mermaidHost()).toBe(siteMermaid);
    expect((await siteMermaid.diagrams()).default).toEqual({});
    const runtime = (await siteMermaid.runtime()).default;
    expect(runtime.settings.palettes).toBeDefined();
    await expect(runtime.load()).rejects.toThrow("not loaded");
  });
});

const diagrams = pageBySlug("writing/diagrams");

describe.each(LOCALES)("the Mermaid diagram of the writing guide, in %s", (locale) => {
  if (diagrams === undefined) throw new Error("No writing/diagrams page");
  const source = sourceOf(diagrams, locale);
  const [diagram] = mermaidSources(source);

  it("is a diagram the build draws, with a title and a description", () => {
    expect(hasMermaid(source)).toBe(true);
    expect(diagram).toContain("accTitle:");
    expect(diagram).toContain("accDescr:");
  });

  it("stays text in the page's Markdown, llms-full.txt and the search index", () => {
    expect(source).toContain(diagram);
    const full = llmsFullTxt((page) => sourceOf(page, locale));
    const index = JSON.stringify(buildIndex(allSources(locale), locale));
    for (const text of [source, full, index]) expect(text).not.toContain("<svg");
    if (locale === "en") expect(full).toContain(diagram);
  });
});
