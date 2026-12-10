import { describe, expect, it } from "vitest";
import { isSafeAttribute, isSafeValue, sanitizeCss, sanitizeSvg } from "./sanitize";

const svg = (inner: string, attrs = "") =>
  `<svg xmlns="http://www.w3.org/2000/svg"${attrs}>${inner}</svg>`;

describe("sanitizeSvg: what a drawing keeps", () => {
  it.each([
    ["a group and a path", '<g class="node"><path d="M0 0L1 1"/></g>'],
    ["text with a span", '<text x="1"><tspan dy="2">Label</tspan></text>'],
    ["a marker in defs", '<defs><marker id="arrow"><path d="M0"/></marker></defs>'],
    ["a reference to the marker", '<path marker-end="url(#arrow)"/>'],
    ["a quoted reference", "<path fill=\"url('#grad')\"/>"],
    ["a link inside the diagram", '<a href="#node">x</a>'],
    ["an xlink inside the diagram", '<use xlink:href="#shape"/>'],
    ["a title and a description", "<title>Flow</title><desc>Boxes</desc>"],
    ["a gradient", '<linearGradient id="g"><stop offset="0" stop-color="#fff"/></linearGradient>'],
    ["a filter", '<filter id="f"><feGaussianBlur stdDeviation="2"/></filter>'],
    ["an inline style", '<rect style="fill:#fff;stroke:#000"/>'],
    ["light-dark colors", '<rect style="fill:light-dark(#fff, #000)"/>'],
    ["a style sheet", "<style>#m .node rect{fill:#fff;stroke:#000;}</style>"],
    ["an HTML label", "<foreignObject><div><span>a</span><br/>b</div></foreignObject>"],
    ["an aria role", '<g role="graphics-document" aria-roledescription="flowchart"/>'],
  ])("%s", (_name, inner) => {
    const out = sanitizeSvg(svg(inner));
    // The same after a second pass: what is kept is final.
    expect(sanitizeSvg(out)).toBe(out);
    expect(out.startsWith("<svg")).toBe(true);
    for (const word of ["path", "text", "marker", "url(#", "Flow", "style", "div", "aria"]) {
      if (inner.includes(word)) expect(out).toContain(word);
    }
  });

  it("keeps the attributes of the root", () => {
    expect(sanitizeSvg(svg("", ' id="m1" viewBox="0 0 10 10" style="max-width:10px"'))).toBe(
      '<svg xmlns="http://www.w3.org/2000/svg" id="m1" viewBox="0 0 10 10" style="max-width:10px"></svg>',
    );
  });

  it("closes every element, as HTML reads SVG in a page", () => {
    expect(sanitizeSvg(svg('<path d="M0"/>'))).toBe(
      '<svg xmlns="http://www.w3.org/2000/svg"><path d="M0"></path></svg>',
    );
  });
});

describe("sanitizeSvg: what a drawing loses", () => {
  it.each([
    ["a script", '<script>alert(1)</script><g id="kept"/>', "alert"],
    ["a script written empty", '<script href="x.js"/><g id="kept"/>', "script"],
    ["a script in a group", '<g id="kept"><script>alert(1)</script></g>', "alert"],
    ["a script in CDATA", '<script><![CDATA[alert(1)]]></script><g id="kept"/>', "alert"],
    ["an event handler", '<g id="kept" onclick="alert(1)"/>', "onclick"],
    ["an event handler in capitals", '<g id="kept" ONLOAD="alert(1)"/>', "alert"],
    ["a javascript: link", '<a href="javascript:alert(1)"><g id="kept"/></a>', "javascript"],
    ["a link spelled with blanks", '<a href=" java\tscript:alert(1)"><g id="kept"/></a>', "script"],
    ["a link to another site", '<a href="https://example.com"><g id="kept"/></a>', "example"],
    [
      "an xlink to another site",
      '<use id="kept" xlink:href="https://example.com/a.svg#x"/>',
      "example",
    ],
    ["an image", '<image href="https://example.com/a.png"/><g id="kept"/>', "image"],
    [
      "an iframe in a label",
      '<foreignObject><iframe src="x"/></foreignObject><g id="kept"/>',
      "iframe",
    ],
    [
      "a form in a label",
      '<foreignObject><form action="x"/></foreignObject><g id="kept"/>',
      "form",
    ],
    ["an img in a label", '<foreignObject><img src="x"/></foreignObject><g id="kept"/>', "img"],
    [
      "a style sheet in a label",
      '<foreignObject><style>*{}</style></foreignObject><g id="kept"/>',
      "style",
    ],
    [
      "svg inside a label",
      '<foreignObject><svg onload="x"/></foreignObject><g id="kept"/>',
      "onload",
    ],
    [
      "an animation",
      '<g id="kept"><animate attributeName="href" to="javascript:x"/></g>',
      "animate",
    ],
    ["a set", '<g id="kept"><set attributeName="onclick" to="x"/></g>', "set"],
    ["an unknown element and its content", '<blink><g id="gone"/></blink><g id="kept"/>', "gone"],
    ["a data address", '<rect id="kept" fill="url(data:image/svg+xml,x)"/>', "data:"],
    [
      "an outside address in a value",
      '<rect id="kept" fill="url(https://example.com/x)"/>',
      "example",
    ],
    [
      "an outside address with quotes",
      '<rect id="kept" fill="url(\'https://example.com/x\')"/>',
      "example",
    ],
    ["a CSS expression", '<rect id="kept" style="width:expression(alert(1))"/>', "expression"],
    ["a binding", '<rect id="kept" style="-moz-binding:url(#x)"/>', "binding"],
    ["a behavior", '<rect id="kept" style="behavior:url(#x)"/>', "behavior"],
    ["a CSS escape", '<rect id="kept" style="background:u\\72l(https://e.com)"/>', "e.com"],
    [
      "an image-set",
      '<rect id="kept" style="background:image-set(\'https://e.com\' 1x)"/>',
      "e.com",
    ],
    ["a srcdoc", '<foreignObject><div id="kept" srcdoc="x"></div></foreignObject>', "srcdoc"],
    ["a namespaced attribute", '<g id="kept" xml:base="https://e.com/"/>', "e.com"],
    ["another namespace's attribute", '<g id="kept" ev:event="click"/>', "ev:"],
    ["a comment", '<!-- secret --><g id="kept"/>', "secret"],
    ["a processing instruction", '<?xml-stylesheet href="x.css"?><g id="kept"/>', "stylesheet"],
  ])("%s", (_name, inner, gone) => {
    const out = sanitizeSvg(svg(inner));
    expect(out).not.toContain(gone);
    expect(out).toContain("kept");
  });

  it.each([
    ["an import", "@import url(https://e.com/x.css);.a{fill:#fff}", "e.com"],
    ["an import without url", '@import "https://e.com/x.css";.a{fill:#fff}', "e.com"],
    ["a font from elsewhere", "@font-face{src:url(https://e.com/f.woff)}.a{fill:#fff}", "e.com"],
    ["a background from elsewhere", ".b{background:url(https://e.com)}.a{fill:#fff}", "e.com"],
    ["an expression", ".b{width:expression(alert(1))}.a{fill:#fff}", "alert"],
    ["a javascript address", ".b{background:url(javascript:alert(1))}.a{fill:#fff}", "alert"],
    ["an escaped word", ".b{background:\\75rl(https://e.com)}.a{fill:#fff}", "e.com"],
  ])("cuts %s from a style sheet", (_name, css, gone) => {
    const out = sanitizeSvg(svg(`<style>${css}</style>`));
    expect(out).not.toContain(gone);
    expect(out).toContain("fill:#fff");
  });

  it("closes what the text left open, and ignores a stray closing tag", () => {
    expect(sanitizeSvg('<svg><g id="a"></x><path d="M0">')).toBe(
      '<svg><g id="a"><path d="M0"></path></g></svg>',
    );
  });

  it("closes the elements a closing tag skips", () => {
    expect(sanitizeSvg("<svg><g><text>a</g></svg>")).toBe("<svg><g><text>a</text></g></svg>");
  });

  it.each([
    ["a root that is not svg", '<g id="a"><path d="M0"/></g>'],
    ["a script at the root", "<script>alert(1)</script>"],
    ["an HTML root", '<div><svg id="a"/></div>'],
  ])("keeps nothing of %s", (_name, xml) => {
    expect(sanitizeSvg(xml)).toBe("");
  });

  it("escapes text, so no label becomes markup", () => {
    const out = sanitizeSvg(svg("<text>&lt;img src=x onerror=alert(1)&gt;</text>"));
    expect(out).toContain("&lt;img src=x onerror=alert(1)&gt;");
    expect(out).not.toContain("<img");
  });

  it("escapes an attribute's quotes", () => {
    const out = sanitizeSvg(svg('<g aria-label="&quot; onload=&quot;x"/>'));
    expect(out).toContain('aria-label="&quot; onload=&quot;x"');
  });
});

describe("the rules for values and attributes", () => {
  it.each([
    ["#fff", true],
    ["url(#a)", true],
    ['url("#a")', true],
    ["url( #a )", true],
    ["url(#a) url(#b)", true],
    ["url(#a) url(b)", false],
    ["JavaScript:x", false],
    ["vbscript:x", false],
    ["data:text/html,x", false],
    ["d a t a :x", false],
    ["\\61", false],
    ["src(x)", false],
  ])("isSafeValue(%j) is %s", (value, expected) => {
    expect(isSafeValue(value)).toBe(expected);
  });

  it.each([
    [["id", "a"], true],
    [["onclick", "x"], false],
    [["onmouseover", ""], false],
    [["href", "#a"], true],
    [["href", " #a"], true],
    [["href", "/a"], false],
    [["HREF", "https://e.com"], false],
    [["xlink:href", "#a"], true],
    [["xlink:href", "a"], false],
    [["xmlns:xlink", "http://www.w3.org/1999/xlink"], true],
    [["xml:space", "preserve"], true],
    [["xml:base", "x"], false],
    [["src", "#a"], false],
    [["srcdoc", "x"], false],
    [["action", "x"], false],
    [["formaction", "x"], false],
    [["fill", "url(https://e.com)"], false],
  ] as const)("isSafeAttribute(%j) is %s", (attribute, expected) => {
    expect(isSafeAttribute(attribute)).toBe(expected);
  });

  it.each([
    [".a{fill:#fff;stroke:#000}", ".a{fill:#fff;stroke:#000}"],
    [".a{fill:#fff;background:url(x)}", ".a{fill:#fff;}"],
    [".a{background:url(x);fill:#fff}", ".a{;fill:#fff}"],
    ["@keyframes d{from{x:0}to{x:1}}", "@keyframes d{from{x:0}to{x:1}}"],
    ["", ""],
  ])("sanitizeCss(%j) is %j", (css, expected) => {
    expect(sanitizeCss(css)).toBe(expected);
  });

  it("reads a long hostile text in time that grows with its length", () => {
    const texts = [
      svg("<g>".repeat(20_000)),
      svg(`<style>${"url(".repeat(50_000)}</style>`),
      svg(`<g style="${"url(#".repeat(50_000)}"/>`),
      svg("<blink>".repeat(20_000)),
    ];
    for (const text of texts) {
      const started = performance.now();
      sanitizeSvg(text);
      expect(performance.now() - started).toBeLessThan(3000);
    }
  });
});

describe("sanitizeSvg: elements where only text may be", () => {
  const OUTSIDE = "example.invalid";

  it.each([
    [
      "a style sheet in a title",
      `<svg><title><style><g>{}body{background:url(https://${OUTSIDE}/x) red!important}</g></style></title></svg>`,
    ],
    [
      "a style sheet in a description",
      `<svg><desc><style>body{background:url(https://${OUTSIDE})}</style></desc></svg>`,
    ],
    [
      "a group in a style sheet",
      `<svg><style><g>body{background:url(https://${OUTSIDE})}</g></style></svg>`,
    ],
    [
      "a text in a style sheet",
      `<svg><style><text>body{background:url(https://${OUTSIDE})}</text></style></svg>`,
    ],
    [
      "a style sheet in a style sheet",
      `<svg><style><style>@import url(https://${OUTSIDE});</style></style></svg>`,
    ],
    [
      "a link in a title",
      `<svg><title><a href="#x"><style>*{background:url(https://${OUTSIDE})}</style></a></title></svg>`,
    ],
    [
      "a group in a title",
      `<svg><g><title><g><style>*{background:url(https://${OUTSIDE})}</style></g></title></g></svg>`,
    ],
    ["a group in a description", `<svg><desc><g id="x"><text>${OUTSIDE}</text></g></desc></svg>`],
    [
      "a label in a title",
      `<svg><title><foreignObject><div>${OUTSIDE}</div></foreignObject></title></svg>`,
    ],
  ])("drops %s", (_name, xml) => {
    const out = sanitizeSvg(xml);
    expect(out).not.toContain(OUTSIDE);
    expect(out).not.toMatch(/<(title|desc|style)[^>]*><[a-z]/);
    expect(out.startsWith("<svg")).toBe(true);
  });

  it("keeps the text of a title, a description and a style sheet", () => {
    expect(
      sanitizeSvg("<svg><title>Flow</title><desc>A to B</desc><style>.a{fill:#fff}</style></svg>"),
    ).toBe("<svg><title>Flow</title><desc>A to B</desc><style>.a{fill:#fff}</style></svg>");
  });

  it("checks the CSS of every text inside a style sheet", () => {
    const out = sanitizeSvg(
      `<svg><style>.a{fill:#fff}<![CDATA[body{background:url(https://${OUTSIDE})}]]>.b{fill:#000}</style></svg>`,
    );
    expect(out).not.toContain(OUTSIDE);
    expect(out).toContain(".a{fill:#fff}");
  });
});

describe("sanitizeSvg: attributes of HTML that fetch", () => {
  it.each([
    ["table", "background"],
    ["td", "background"],
    ["div", "background"],
    ["span", "srcset"],
    ["p", "poster"],
    ["div", "ping"],
    ["div", "data"],
    ["div", "cite"],
    ["div", "longdesc"],
    ["div", "manifest"],
    ["div", "src"],
    ["div", "action"],
    ["div", "formaction"],
    ["div", "lowsrc"],
    ["div", "unknown"],
  ])("drops %s %s", (element, attribute) => {
    const out = sanitizeSvg(
      `<svg><foreignObject><${element} ${attribute}="https://example.invalid/x" class="kept">a</${element}></foreignObject></svg>`,
    );
    expect(out).not.toContain("example.invalid");
    expect(out).toContain('class="kept"');
  });

  it.each(["background", "srcset", "ping", "data", "cite"])("drops %s on SVG", (attribute) => {
    const out = sanitizeSvg(`<svg><g ${attribute}="https://example.invalid/x" id="kept"/></svg>`);
    expect(out).not.toContain("example.invalid");
    expect(out).toContain('id="kept"');
  });

  it.each([
    [["class", "a"], true],
    [["style", "color:red"], true],
    [["aria-hidden", "true"], true],
    [["colspan", "2"], true],
    [["background", "x"], false],
    [["width", "2"], false],
    [["data-x", "1"], false],
  ] as const)("on HTML, isSafeAttribute(%j) is %s", (attribute, expected) => {
    expect(isSafeAttribute(attribute, true)).toBe(expected);
  });
});
