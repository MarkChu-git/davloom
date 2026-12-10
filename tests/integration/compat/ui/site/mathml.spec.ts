import { expect, test } from "./fixtures";
import { PAGES } from "./site";

// The MathML of every formula, as the page is served: each element whose number of children is fixed
// has exactly that many. Firefox reports such an element while its HTML parser has read only part of
// it (see the console fixture in fixtures.ts), so its message is no proof of an error; this is.
// The browser's own parser reads the HTML (`DOMParser`, so none of the page's code runs): happy-dom,
// which `html.ts` uses, drops the MathML of a KaTeX formula.

/** The MathML elements with a fixed number of children, and that number. */
const ARITY: Readonly<Record<string, number>> = {
  msup: 2,
  msub: 2,
  mfrac: 2,
  mroot: 2,
  munder: 2,
  mover: 2,
  msubsup: 3,
  munderover: 3,
};

test("every MathML element with a fixed number of children has that many, on every page", async ({
  page,
  request,
}) => {
  const wrong: string[] = [];
  let checked = 0;
  for (const { path } of PAGES) {
    const response = await request.get(path);
    expect(response.status(), `${path} answers 200`).toBe(200);
    const html = await response.text();
    if (!html.includes("<math")) continue;
    const found = await page.evaluate(
      ({ source, arity }) => {
        const document = new DOMParser().parseFromString(source, "text/html");
        const counts: [string, number][] = [];
        for (const element of document.getElementsByTagNameNS(
          "http://www.w3.org/1998/Math/MathML",
          "*",
        )) {
          if (arity[element.localName] !== undefined) {
            counts.push([element.localName, element.children.length]);
          }
        }
        return counts;
      },
      { source: html, arity: ARITY },
    );
    for (const [name, children] of found) {
      checked++;
      if (children !== ARITY[name]) {
        wrong.push(`${path}: <${name}> has ${children} children, not ${ARITY[name]}`);
      }
    }
  }
  expect(wrong).toEqual([]);
  // The site has formulas, so the check reads some: an empty run would prove nothing.
  expect(checked).toBeGreaterThan(0);
});
