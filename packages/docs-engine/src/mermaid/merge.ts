// One SVG for both color modes. Mermaid draws a diagram in one palette at a time, and the drawing
// in the light palette and the one in the dark palette differ only in their colors. Each color that
// differs becomes CSS's `light-dark(light, dark)`, so the page's `color-scheme` picks the one to
// show, in a stylesheet, with no script and with the picture written once.

import { serializeXml, tokenizeXml, type XmlAttribute, type XmlToken } from "./xml";

/** Why two drawings could not be made one: they differ in more than their colors. */
export class MergeError extends Error {
  override readonly name = "MergeError";
}

/** The attributes of SVG that hold a color, which a stylesheet's `light-dark()` takes the place of. */
const COLOR_ATTRIBUTES = new Set([
  "fill",
  "stroke",
  "stop-color",
  "flood-color",
  "lighting-color",
  "color",
]);

/** The color keywords of CSS a drawing may use. */
const NAMED_COLORS = new Set([
  "black",
  "white",
  "gray",
  "grey",
  "silver",
  "red",
  "green",
  "blue",
  "yellow",
  "orange",
  "purple",
  "lightgray",
  "lightgrey",
  "darkgray",
  "darkgrey",
  "whitesmoke",
  "transparent",
  "currentcolor",
]);

const isWordChar = (ch: string | undefined): boolean =>
  ch !== undefined &&
  ((ch >= "a" && ch <= "z") ||
    (ch >= "A" && ch <= "Z") ||
    (ch >= "0" && ch <= "9") ||
    ch === "-" ||
    ch === "_");

const isHex = (ch: string | undefined): boolean =>
  ch !== undefined &&
  ((ch >= "0" && ch <= "9") || (ch >= "a" && ch <= "f") || (ch >= "A" && ch <= "F"));

const FUNCTIONS = ["rgb(", "rgba(", "hsl(", "hsla("];

/**
 * Where a color that starts at `at` ends, or -1: `#` and three, four, six or eight hex digits, a
 * call of `rgb`, `rgba`, `hsl` or `hsla`, or a color keyword, each a whole word.
 */
export const colorEnd = (text: string, at: number): number => {
  if (isWordChar(text[at - 1]) || text[at - 1] === "#") return -1;
  if (text[at] === "#") {
    let end = at + 1;
    while (isHex(text[end])) end++;
    const digits = end - at - 1;
    const whole = !isWordChar(text[end]);
    return whole && (digits === 3 || digits === 4 || digits === 6 || digits === 8) ? end : -1;
  }
  const lower = text.slice(at, at + 5).toLowerCase();
  const call = FUNCTIONS.find((name) => lower.startsWith(name));
  if (call !== undefined) {
    const close = text.indexOf(")", at + call.length);
    return close === -1 ? -1 : close + 1;
  }
  let end = at;
  while (isWordChar(text[end])) end++;
  return end > at && NAMED_COLORS.has(text.slice(at, end).toLowerCase()) ? end : -1;
};

/**
 * One text from the same text in two palettes: what is the same is kept, and each color that
 * differs becomes `light-dark(light, dark)`. Throws `MergeError` when the two differ in anything
 * but a color.
 */
export const mergeColors = (light: string, dark: string): string => {
  if (light === dark) return light;
  let out = "";
  let i = 0;
  let j = 0;
  while (i < light.length || j < dark.length) {
    const lightEnd = colorEnd(light, i);
    const darkEnd = colorEnd(dark, j);
    if (lightEnd !== -1 && darkEnd !== -1) {
      const a = light.slice(i, lightEnd);
      const b = dark.slice(j, darkEnd);
      out += a === b ? a : `light-dark(${a}, ${b})`;
      i = lightEnd;
      j = darkEnd;
      continue;
    }
    if (lightEnd !== -1 || darkEnd !== -1 || light[i] !== dark[j]) {
      throw new MergeError(`The drawings differ in more than a color: "${light}" and "${dark}"`);
    }
    out += light[i];
    i++;
    j++;
  }
  return out;
};

/** A style attribute's text with one more declaration at its end. */
const withDeclaration = (style: string | undefined, declaration: string): string => {
  const text = (style ?? "").trim();
  return text === "" ? declaration : `${text}${text.endsWith(";") ? "" : ";"}${declaration}`;
};

const mergeAttributes = (
  name: string,
  light: readonly XmlAttribute[],
  dark: readonly XmlAttribute[],
): XmlAttribute[] => {
  if (light.length !== dark.length) throw new MergeError(`<${name}> has other attributes`);
  const kept: XmlAttribute[] = [];
  const moved: string[] = [];
  for (const [index, [key, a]] of light.entries()) {
    const [otherKey, b] = dark[index] ?? ["", ""];
    if (key !== otherKey) throw new MergeError(`<${name}> has other attributes`);
    if (a === b) kept.push([key, a]);
    else if (key === "style") kept.push([key, mergeColors(a, b)]);
    else if (COLOR_ATTRIBUTES.has(key)) moved.push(`${key}:${mergeColors(a, b)}`);
    else throw new MergeError(`<${name}> differs in ${key}`);
  }
  if (moved.length === 0) return kept;
  // An attribute that is not CSS cannot hold `light-dark()`: the color goes into the style.
  const style = kept.find(([key]) => key === "style")?.[1];
  const declarations = String(moved.reduce<string | undefined>(withDeclaration, style));
  return [...kept.filter(([key]) => key !== "style"), ["style", declarations]];
};

/**
 * One SVG that shows the light drawing on a light page and the dark one on a dark page. Both are
 * sanitized SVG of the same diagram, drawn with the same ids. Throws `MergeError` when they are
 * not the same picture in other colors.
 */
export const mergeSchemes = (light: string, dark: string): string => {
  const a = tokenizeXml(light);
  const b = tokenizeXml(dark);
  if (a.length !== b.length) throw new MergeError("The drawings have other elements");
  const merged = a.map((token, index): XmlToken => {
    const other = b[index];
    if (token.type === "text" && other?.type === "text") {
      return { type: "text", text: mergeColors(token.text, other.text) };
    }
    if (token.type === "close" && other?.type === "close" && token.name === other.name) {
      return token;
    }
    if (token.type === "open" && other?.type === "open" && token.name === other.name) {
      return { ...token, attrs: mergeAttributes(token.name, token.attrs, other.attrs) };
    }
    throw new MergeError("The drawings have other elements");
  });
  return serializeXml(merged);
};
