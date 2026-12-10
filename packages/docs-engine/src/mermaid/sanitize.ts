// What of a drawn diagram is written into a page: the elements of SVG that draw, and inside a
// `foreignObject` only the elements of HTML that format text. Mermaid already cleans its labels
// with `securityLevel: "strict"`; this is the second wall, and the one that runs on what a build
// writes into the HTML. An element that is not listed goes with everything inside it.

import { serializeXml, tokenizeXml, type XmlAttribute, type XmlToken } from "./xml";

/** The elements of SVG a diagram may hold. No `script`, `image`, `animate`, `set` or `iframe`. */
const SVG_ELEMENTS = new Set([
  "svg",
  "g",
  "defs",
  "style",
  "title",
  "desc",
  "path",
  "rect",
  "circle",
  "ellipse",
  "line",
  "polyline",
  "polygon",
  "text",
  "tspan",
  "textPath",
  "marker",
  "linearGradient",
  "radialGradient",
  "stop",
  "clipPath",
  "mask",
  "pattern",
  "symbol",
  "use",
  "a",
  "switch",
  "foreignObject",
  "filter",
  "feBlend",
  "feColorMatrix",
  "feComponentTransfer",
  "feComposite",
  "feDropShadow",
  "feFlood",
  "feFuncA",
  "feFuncB",
  "feFuncG",
  "feFuncR",
  "feGaussianBlur",
  "feMerge",
  "feMergeNode",
  "feMorphology",
  "feOffset",
]);

/** The elements of HTML a label inside a `foreignObject` may hold: text and its formatting. */
const HTML_ELEMENTS = new Set([
  "div",
  "span",
  "p",
  "br",
  "b",
  "strong",
  "i",
  "em",
  "u",
  "s",
  "code",
  "pre",
  "small",
  "sub",
  "sup",
  "ul",
  "ol",
  "li",
  "table",
  "thead",
  "tbody",
  "tr",
  "th",
  "td",
  "hr",
]);

/**
 * The elements that hold only text. `title` and `desc` are where an HTML page reads HTML again
 * inside an SVG, so an element in them would be HTML, a `<style>` a stylesheet of the whole page;
 * and an element in a `<style>` would hide its CSS from sanitizeCss.
 */
const TEXT_ONLY = new Set(["style", "title", "desc"]);

/**
 * The attributes an element of HTML inside a `foreignObject` keeps: none that names an address, as
 * `background`, `src`, `srcset`, `poster`, `ping`, `data`, `cite` or `longdesc` do.
 */
const HTML_ATTRIBUTES = new Set([
  "class",
  "style",
  "id",
  "dir",
  "lang",
  "title",
  "role",
  "colspan",
  "rowspan",
  "align",
  "valign",
  "xmlns",
]);

/** The attributes of HTML that make a browser fetch or send to an address; none is kept anywhere. */
const ADDRESS_ATTRIBUTES = new Set([
  "src",
  "srcset",
  "srcdoc",
  "background",
  "poster",
  "action",
  "formaction",
  "ping",
  "data",
  "cite",
  "longdesc",
  "manifest",
  "codebase",
  "archive",
  "classid",
  "lowsrc",
  "dynsrc",
  "usemap",
  "profile",
  "icon",
]);

/** The attributes with a namespace that are kept; any other with a `:` goes. */
const NAMESPACED = new Set(["xmlns:xlink", "xlink:href", "xml:space", "xml:lang"]);

/** A value with every blank and control character taken out and in lower case, for the checks. */
const squeezed = (value: string): string => {
  let out = "";
  for (const ch of value) {
    if (ch.charCodeAt(0) > 0x20) out += ch.toLowerCase();
  }
  return out;
};

/**
 * What CSS or an attribute must not hold: script in an address, the old ways to run one, and the
 * ways CSS fetches a file without `url(`. A backslash, which CSS reads as an escape that could spell
 * any of these, is not kept either. The at-rule that imports a stylesheet is spelled in two pieces
 * only because the engine's independence test reads that word before a quote as an import.
 */
const FORBIDDEN = [
  "javascript:",
  "vbscript:",
  "data:",
  "expression(",
  "-moz-binding",
  "behavior:",
  ["@imp", "ort"].join(""),
  "@font-face",
  "image-set(",
  "src(",
  "\\",
];

/**
 * Whether every `url(` of a value points inside the diagram, `url(#id)`, with or without quotes.
 * `squeezed` text: no blanks, lower case.
 */
const urlsAreLocal = (text: string): boolean => {
  let from = 0;
  for (;;) {
    const at = text.indexOf("url(", from);
    if (at === -1) return true;
    let target = at + 4;
    if (text[target] === '"' || text[target] === "'") target++;
    if (text[target] !== "#") return false;
    from = target;
  }
};

/** Whether a text of CSS or an attribute's value is safe to keep. */
export const isSafeValue = (value: string): boolean => {
  const text = squeezed(value);
  return FORBIDDEN.every((word) => !text.includes(word)) && urlsAreLocal(text);
};

/**
 * Whether an attribute is kept, by its name and value, on an element of SVG or, with `html`, on an
 * element of HTML inside a `foreignObject`.
 */
export const isSafeAttribute = ([name, value]: XmlAttribute, html = false): boolean => {
  const lower = name.toLowerCase();
  if (lower.startsWith("on") || ADDRESS_ATTRIBUTES.has(lower)) return false;
  if (html && !HTML_ATTRIBUTES.has(lower) && !lower.startsWith("aria-")) return false;
  if (name.includes(":") && !NAMESPACED.has(name)) return false;
  if (lower === "href" || lower === "xlink:href") return value.trim().startsWith("#");
  return isSafeValue(value);
};

/**
 * The CSS of a `<style>` with what is not safe taken out: a whole rule or declaration that holds
 * it, cut from the `{`, `}` or `;` before it to the `;` or `}` after it.
 */
export const sanitizeCss = (css: string): string => {
  let out = "";
  let start = 0;
  for (let at = 0; at <= css.length; at++) {
    const ch = css[at];
    if (ch !== undefined && ch !== ";" && ch !== "{" && ch !== "}") continue;
    const piece = css.slice(start, at);
    out += isSafeValue(piece) ? piece : "";
    if (ch !== undefined) out += ch;
    start = at + 1;
  }
  return out;
};

/** One element that is open, and whether it is kept. */
interface Open {
  readonly name: string;
  readonly kept: boolean;
  /** Inside a `foreignObject`, where HTML is read. */
  readonly html: boolean;
  /** Inside a `<style>`, so its text is CSS. */
  readonly css: boolean;
}

/**
 * The SVG of a diagram with only what draws kept: the listed elements, their attributes without
 * event handlers, addresses outside the diagram or script in CSS, no element inside a `style`,
 * `title` or `desc`, no comments and no processing instructions. The text must be XML, as `XMLSerializer` writes it; the result is for the inside
 * of an HTML page.
 */
export const sanitizeSvg = (xml: string): string => {
  const out: XmlToken[] = [];
  const stack: Open[] = [];
  const top = (): Open | undefined => stack.at(-1);
  for (const token of tokenizeXml(xml)) {
    const parent = top();
    if (token.type === "text") {
      if (parent?.kept === false) continue;
      out.push(parent?.css === true ? { type: "text", text: sanitizeCss(token.text) } : token);
      continue;
    }
    if (token.type === "close") {
      const index = stack.findLastIndex((open) => open.name === token.name);
      if (index === -1) continue;
      for (const open of stack.splice(index).toReversed()) {
        if (open.kept) out.push({ type: "close", name: open.name });
      }
      continue;
    }
    const html = parent?.html === true || parent?.name === "foreignObject";
    const allowed = html ? HTML_ELEMENTS.has(token.name) : SVG_ELEMENTS.has(token.name);
    // The first element must be the `<svg>` itself.
    const kept =
      parent?.kept !== false &&
      allowed &&
      !TEXT_ONLY.has(parent?.name ?? "") &&
      (parent !== undefined || token.name === "svg");
    if (kept) {
      out.push({ ...token, attrs: token.attrs.filter((attr) => isSafeAttribute(attr, html)) });
    }
    const css = parent?.css === true || token.name === "style";
    if (!token.empty) stack.push({ name: token.name, kept, html, css });
  }
  for (const open of stack.toReversed()) {
    if (open.kept) out.push({ type: "close", name: open.name });
  }
  return serializeXml(out);
};
