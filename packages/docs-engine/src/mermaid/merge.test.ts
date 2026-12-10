import { describe, expect, it } from "vitest";
import { colorEnd, MergeError, mergeColors, mergeSchemes } from "./merge";

describe("colorEnd", () => {
  it.each([
    ["#fff", 0, 4],
    ["#ffff", 0, 5],
    ["#ffffff", 0, 7],
    ["#ffffff80", 0, 9],
    ["#ff", 0, -1],
    ["#fffff", 0, -1],
    ["#ffffffg", 0, -1],
    ["#abc;", 0, 4],
    ["rgb(1, 2, 3) x", 0, 12],
    ["RGBA(1,2,3,.5)", 0, 14],
    ["hsl(1 2% 3%)", 0, 12],
    ["hsla(1,2%,3%,1)", 0, 15],
    ["rgb(1,2", 0, -1],
    ["white;", 0, 5],
    ["Black", 0, 5],
    ["currentColor", 0, 12],
    ["whitespace", 0, -1],
    ["fill:red", 5, 8],
    ["bored", 2, -1],
    ["a#fff", 1, -1],
    ["##fff", 1, -1],
    ["", 0, -1],
  ])("colorEnd(%j, %d) is %d", (text, at, end) => {
    expect(colorEnd(text, at)).toBe(end);
  });
});

describe("mergeColors", () => {
  it.each([
    ["same text", "fill:#fff", "fill:#fff", "fill:#fff"],
    ["one color", "fill:#fff", "fill:#000", "fill:light-dark(#fff, #000)"],
    [
      "two colors",
      "fill:#fff;stroke:#111",
      "fill:#000;stroke:#111111",
      "fill:light-dark(#fff, #000);stroke:light-dark(#111, #111111)",
    ],
    ["a color of other length", "#fff", "rgb(0, 0, 0)", "light-dark(#fff, rgb(0, 0, 0))"],
    ["named colors", "fill:white", "fill:black", "fill:light-dark(white, black)"],
    ["equal colors kept once", "fill:#abc x", "fill:#abc x", "fill:#abc x"],
    [
      "a color in a rule",
      "#m .node rect{fill:#ffffff;}",
      "#m .node rect{fill:#1e1e1e;}",
      "#m .node rect{fill:light-dark(#ffffff, #1e1e1e);}",
    ],
    ["an empty text", "", "", ""],
  ])("%s", (_name, light, dark, merged) => {
    expect(mergeColors(light, dark)).toBe(merged);
  });

  it.each([
    ["a number", "width:10px", "width:12px"],
    ["a word", "fill:#fff", "fill:none"],
    ["a longer text", "fill:#fff", "fill:#fff;x"],
    ["a shorter text", "fill:#fff;x", "fill:#fff"],
    ["a word against a color", "fill:none", "fill:#000"],
  ])("refuses texts that differ in %s", (_name, light, dark) => {
    expect(() => mergeColors(light, dark)).toThrow(MergeError);
  });
});

describe("mergeSchemes", () => {
  it("makes one SVG whose colors follow the page's mode", () => {
    const light =
      '<svg id="m"><style>#m .node{fill:#ffffff;}</style><rect fill="#ffffff" stroke="#474747" width="10"/><text fill="#000">A</text></svg>';
    const dark =
      '<svg id="m"><style>#m .node{fill:#1e1e1e;}</style><rect fill="#1e1e1e" stroke="#9e9e9e" width="10"/><text fill="#fff">A</text></svg>';
    expect(mergeSchemes(light, dark)).toBe(
      '<svg id="m"><style>#m .node{fill:light-dark(#ffffff, #1e1e1e);}</style>' +
        '<rect width="10" style="fill:light-dark(#ffffff, #1e1e1e);stroke:light-dark(#474747, #9e9e9e)"></rect>' +
        '<text style="fill:light-dark(#000, #fff)">A</text></svg>',
    );
  });

  it.each([
    [
      "a style without a semicolon",
      'style="opacity:1"',
      'style="opacity:1;fill:light-dark(#fff, #000)"',
    ],
    [
      "a style with a semicolon",
      'style="opacity:1;"',
      'style="opacity:1;fill:light-dark(#fff, #000)"',
    ],
    ["an empty style", 'style=""', 'style="fill:light-dark(#fff, #000)"'],
  ])("adds a moved color to %s", (_name, style, merged) => {
    expect(
      mergeSchemes(`<svg><g ${style} fill="#fff"/></svg>`, `<svg><g ${style} fill="#000"/></svg>`),
    ).toBe(`<svg><g ${merged}></g></svg>`);
  });

  it("merges the colors of a style attribute in place", () => {
    expect(
      mergeSchemes('<svg><g style="fill:#fff"/></svg>', '<svg><g style="fill:#000"/></svg>'),
    ).toBe('<svg><g style="fill:light-dark(#fff, #000)"></g></svg>');
  });

  it("keeps an SVG that is the same in both modes", () => {
    const same = '<svg><path d="M0 0"></path></svg>';
    expect(mergeSchemes(same, same)).toBe(same);
  });

  it.each([
    ["another element", "<svg><g/></svg>", "<svg><path/></svg>"],
    ["more elements", "<svg><g/></svg>", "<svg><g/><g/></svg>"],
    ["text against an element", "<svg>a</svg>", "<svg><g/></svg>"],
    ["another closing tag", "<svg><g></g></svg>", "<svg><g></path></svg>"],
    ["more attributes", '<svg><g id="a"/></svg>', '<svg><g id="a" class="b"/></svg>'],
    ["another attribute", '<svg><g id="a"/></svg>', '<svg><g class="a"/></svg>'],
    ["a shape", '<svg><path d="M0 0"/></svg>', '<svg><path d="M0 1"/></svg>'],
    [
      "a color attribute that is not a color",
      '<svg><g fill="#fff"/></svg>',
      '<svg><g fill="none"/></svg>',
    ],
    ["text", "<svg><text>A</text></svg>", "<svg><text>B</text></svg>"],
  ])("refuses drawings that differ in %s", (_name, light, dark) => {
    expect(() => mergeSchemes(light, dark)).toThrow(MergeError);
  });

  it("names its error", () => {
    expect(new MergeError("x").name).toBe("MergeError");
  });
});
