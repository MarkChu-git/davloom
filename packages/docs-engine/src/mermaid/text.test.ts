import { describe, expect, it } from "vitest";
import { mermaidSources } from "./collect";
import {
  DEFAULT_PALETTES,
  DEFAULT_SETTINGS,
  mermaidConfig,
  themeVariables,
  type MermaidPalette,
} from "./config";
import { hasMermaid, MERMAID_LANGUAGE } from "./detect";
import { accessibilityLine, diagramKey, naturalWidth } from "./source";
import {
  decodeEntities,
  escapeAttribute,
  escapeText,
  isXmlName,
  serializeXml,
  tokenizeXml,
} from "./xml";

describe("hasMermaid", () => {
  it.each([
    ["a fence of backticks", "```mermaid\ngraph TD\n```", true],
    ["a fence of tildes", "~~~mermaid\ngraph TD\n~~~", true],
    ["four backticks", "````mermaid\ngraph TD\n````", true],
    ["a space before the language", "``` mermaid\ngraph TD\n```", true],
    ["a tab before the language", "```\tmermaid\ngraph TD\n```", true],
    ["a title after the language", '```mermaid title="Flow"\ngraph TD\n```', true],
    ["a tab after the language", "```mermaid\tx\ngraph TD\n```", true],
    ["a Windows line end", "```mermaid\r\ngraph TD\r\n```", true],
    ["three spaces of indent", "   ```mermaid\ngraph TD\n   ```", true],
    ["after other text", "# Title\n\nText.\n\n```mermaid\ngraph TD\n```", true],
    ["in a tab", ":::tabs\n== One\n```mermaid\ngraph TD\n```\n:::", true],
    ["four spaces of indent, which is code", "    ```mermaid\ngraph TD", false],
    ["two backticks", "``mermaid\ngraph TD", false],
    ["a longer language", "```mermaidjs\ngraph TD\n```", false],
    ["another language", "```dot\ndigraph {}\n```", false],
    ["the word in text", "Mermaid draws diagrams; ```mermaid in a line.", false],
    ["an empty page", "", false],
    ["a mark other than a fence", "---mermaid", false],
  ])("%s: %s", (_name, markdown, expected) => {
    expect(hasMermaid(markdown)).toBe(expected);
  });

  it("names the language the fence must have", () => {
    expect(MERMAID_LANGUAGE).toBe("mermaid");
  });

  it("reads a long page in one pass", () => {
    const page = `${"text\n".repeat(200_000)}\`\`\`mermaid\ngraph TD\n\`\`\``;
    const started = performance.now();
    expect(hasMermaid(page)).toBe(true);
    expect(performance.now() - started).toBeLessThan(2000);
  });
});

describe("accessibilityLine", () => {
  it.each([
    ["accTitle: Flow\ngraph TD", "accTitle", "Flow"],
    ["graph TD\n  accTitle: Indented title  \n", "accTitle", "Indented title"],
    ["graph TD\naccTitle :Spaced", "accTitle", "Spaced"],
    ["graph TD\naccTitle\t: Tabbed", "accTitle", "Tabbed"],
    ["graph TD\naccDescr: What it shows", "accDescr", "What it shows"],
    ["graph TD\naccTitle:\naccTitle: Second", "accTitle", "Second"],
    ["graph TD\naccTitleX: Not this", "accTitle", undefined],
    ["graph TD\naccTitle Flow", "accTitle", undefined],
    ["graph TD\nA-->B", "accTitle", undefined],
    ["accDescr: Only a description", "accTitle", undefined],
  ] as const)("%j, %s → %s", (source, name, expected) => {
    expect(accessibilityLine(source, name)).toBe(expected);
  });
});

describe("diagramKey", () => {
  it.each([
    // Pinned: the key names the diagram in prerendered HTML, which the browser finds it by.
    ["", "mztntfp"],
    ["a", "m1r9wi7g"],
    ["graph TD", "mj43j9"],
  ])("%j has the key %s", (source, key) => {
    expect(diagramKey(source)).toBe(key);
    expect(diagramKey(source)).toMatch(/^m[0-9a-z]+$/);
  });

  it("differs for texts that differ in one character", () => {
    const keys = new Set(
      ["graph TD\nA-->B", "graph TD\nA-->C", "graph LR\nA-->B", "graph TD\nA-->B "].map(diagramKey),
    );
    expect(keys.size).toBe(4);
  });

  it("is a word an HTML attribute and a CSS selector take as it is", () => {
    for (const source of ["a", "中文", "\u0000", "x".repeat(10_000)]) {
      expect(diagramKey(source)).toMatch(/^m[0-9a-z]{1,7}$/);
    }
  });
});

describe("naturalWidth", () => {
  it.each([
    ['<svg viewBox="0 0 320.4 100">', 320],
    ['<svg viewBox="-8 -8 640.6 200">', 641],
    ['<svg viewBox="0,0,500,10">', 500],
    ['<svg viewBox="0 0 x 10">', 0],
    ['<svg viewBox="0 0 -5 10">', 0],
    ['<svg viewBox="0 0">', 0],
    ["<svg>", 0],
  ])("%s → %d", (svg, width) => {
    expect(naturalWidth(svg)).toBe(width);
  });
});

describe("the configuration Mermaid draws with", () => {
  const palette: MermaidPalette = {
    background: "#010101",
    surface: "#020202",
    muted: "#030303",
    text: "#040404",
    line: "#050505",
    border: "#060606",
  };

  it.each([
    ["primaryColor", "#020202"],
    ["primaryTextColor", "#040404"],
    ["primaryBorderColor", "#050505"],
    ["clusterBkg", "#030303"],
    ["clusterBorder", "#060606"],
    ["lineColor", "#050505"],
    ["background", "#010101"],
    ["noteBkgColor", "#030303"],
    ["actorBorder", "#050505"],
  ])("gives %s the color of its role", (name, value) => {
    expect(themeVariables(palette, false, "Font")[name]).toBe(value);
  });

  it("names the mode and the font", () => {
    expect(themeVariables(palette, true, "Font")).toMatchObject({
      darkMode: true,
      fontFamily: "Font",
      fontSize: "14px",
    });
  });

  it.each(["light", "dark"] as const)(
    "draws the %s mode strictly and the same each time",
    (mode) => {
      const config = mermaidConfig(DEFAULT_SETTINGS, mode, "mkey");
      expect(config).toMatchObject({
        startOnLoad: false,
        securityLevel: "strict",
        theme: "base",
        htmlLabels: false,
        flowchart: { htmlLabels: false },
        deterministicIds: true,
        deterministicIDSeed: "mkey",
        handDrawnSeed: 1,
        suppressErrorRendering: true,
        themeVariables: { darkMode: mode === "dark", primaryColor: DEFAULT_PALETTES[mode].surface },
      });
    },
  );
});

describe("decodeEntities", () => {
  it.each([
    ["a &amp; b", "a & b"],
    ["&lt;tag&gt;", "<tag>"],
    ["&quot;&apos;", "\"'"],
    ["&nbsp;", " "],
    ["&#65;&#x42;&#X43;", "ABC"],
    ["&#0065;", "A"],
    ["&#0;", "�"],
    ["&#xD800;", "�"],
    ["&#x110000;", "�"],
    ["&#12a;", "&#12a;"],
    ["&#;", "&#;"],
    ["&#x;", "&#x;"],
    ["&unknown;", "&unknown;"],
    ["a & b", "a & b"],
    ["&verylongname;", "&verylongname;"],
    ["& &amp;", "& &"],
    ["trailing &", "trailing &"],
  ])("%j → %j", (text, decoded) => {
    expect(decodeEntities(text)).toBe(decoded);
  });
});

describe("escaping", () => {
  it.each([
    ["a<b>&c", "a&lt;b&gt;&amp;c", "a&lt;b&gt;&amp;c"],
    ['say "hi"', 'say "hi"', "say &quot;hi&quot;"],
    ["plain", "plain", "plain"],
  ])("%j", (text, asText, asAttribute) => {
    expect(escapeText(text)).toBe(asText);
    expect(escapeAttribute(text)).toBe(asAttribute);
  });

  it.each([
    ["svg", true],
    ["xlink:href", true],
    ["_a-b.c1", true],
    ["1a", false],
    ["-a", false],
    ["a b", false],
    ["", false],
  ])("isXmlName(%j) is %s", (name, expected) => {
    expect(isXmlName(name)).toBe(expected);
  });
});

describe("tokenizeXml", () => {
  it.each([
    [
      "an element with attributes",
      "<g id=\"a\" class='b' data-x=c>t</g>",
      [
        {
          type: "open",
          name: "g",
          attrs: [
            ["id", "a"],
            ["class", "b"],
            ["data-x", "c"],
          ],
          empty: false,
        },
        { type: "text", text: "t" },
        { type: "close", name: "g" },
      ],
    ],
    [
      "an empty element",
      '<path d="M0"/>',
      [{ type: "open", name: "path", attrs: [["d", "M0"]], empty: true }],
    ],
    [
      "an attribute without a value and blanks around =",
      "<a b c = 'd' >",
      [
        {
          type: "open",
          name: "a",
          attrs: [
            ["b", ""],
            ["c", "d"],
          ],
          empty: false,
        },
      ],
    ],
    [
      "references in text and attributes",
      '<t a="&lt;&amp;">&gt;&#65;</t>',
      [
        { type: "open", name: "t", attrs: [["a", "<&"]], empty: false },
        { type: "text", text: ">A" },
        { type: "close", name: "t" },
      ],
    ],
    [
      "a comment, a processing instruction and a doctype",
      "<?xml version='1.0'?><!DOCTYPE svg><!-- c --><s/>",
      [{ type: "open", name: "s", attrs: [], empty: true }],
    ],
    ["an unclosed comment", "a<!-- c", [{ type: "text", text: "a" }]],
    [
      "CDATA, which is text",
      "<s><![CDATA[a<b]]></s>",
      [
        { type: "open", name: "s", attrs: [], empty: false },
        { type: "text", text: "a<b" },
        { type: "close", name: "s" },
      ],
    ],
    ["unclosed CDATA", "<![CDATA[a<b", [{ type: "text", text: "a<b" }]],
    ["an unclosed processing instruction", "<?x", []],
    ["a < that starts no tag", "a < b", [{ type: "text", text: "a < b" }]],
    ["a < at the end", "a <", [{ type: "text", text: "a <" }]],
    ["a tag the text ends inside", 'a<g id="x', [{ type: "text", text: "a" }]],
    ["an unquoted value at the end", "<g id=x", []],
    ["a tag without its >", "<g", []],
    ["a closing tag without its >", "a</g", [{ type: "text", text: "a" }]],
    ["a closing tag with blanks", "</g >", [{ type: "close", name: "g" }]],
    [
      "a stray slash and equals sign",
      "<g / = a='b'>",
      [{ type: "open", name: "g", attrs: [["a", "b"]], empty: false }],
    ],
  ])("%s", (_name, xml, tokens) => {
    expect(tokenizeXml(xml)).toEqual(tokens);
  });

  it("reads a long broken text in time that grows with its length", () => {
    for (const text of ["<".repeat(100_000), "<a ".repeat(30_000), "&".repeat(100_000)]) {
      const started = performance.now();
      tokenizeXml(text);
      expect(performance.now() - started).toBeLessThan(2000);
    }
  });
});

describe("serializeXml", () => {
  it.each([
    ['<g id="a"><path d="M0"/></g>', '<g id="a"><path d="M0"></path></g>'],
    ["<div>a<br/>b</div>", "<div>a<br/>b</div>"],
    ["<div>a<br></br>b</div>", "<div>a<br/>b</div>"],
    ['<t a="&quot;&lt;">&lt;&amp;</t>', '<t a="&quot;&lt;">&lt;&amp;</t>'],
  ])("%s → %s", (xml, html) => {
    expect(serializeXml(tokenizeXml(xml))).toBe(html);
  });
});

const fence = (text: string, extra = "") => `\`\`\`mermaid${extra}\n${text}\n\`\`\``;

describe("mermaidSources", () => {
  it.each([
    ["no diagram", "# Title\n\n```dot\ndigraph {}\n```", []],
    ["one fence", fence("graph TD\nA-->B"), ["graph TD\nA-->B"]],
    ["a fence with a title", fence("graph LR", ' title="Flow"'), ["graph LR"]],
    [
      "two fences in order",
      `${fence("graph TD")}\n\ntext\n\n${fence("sequenceDiagram")}`,
      ["graph TD", "sequenceDiagram"],
    ],
    ["a fence in a callout", `:::tip\n${fence("graph TD")}\n:::`, ["graph TD"]],
    ["a fence in an example", `\`\`\`\`md example\n${fence("graph TD")}\n\`\`\`\``, ["graph TD"]],
    [
      "a code group",
      `${fence("graph TD", ' tab="One"')}\n\n\`\`\`bash tab="Two"\necho\n\`\`\``,
      ["graph TD"],
    ],
  ])("%s", (_name, markdown, sources) => {
    expect(mermaidSources(markdown)).toEqual(sources);
  });
});
