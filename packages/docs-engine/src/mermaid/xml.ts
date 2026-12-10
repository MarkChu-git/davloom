// A reader and a writer of the XML a browser's `XMLSerializer` writes for an SVG: tags, attributes
// and text, nothing else kept. Each is one pass from left to right with `indexOf`, no regular
// expression, so a long or broken text costs no more than its length.

export type XmlAttribute = readonly [name: string, value: string];

export type XmlToken =
  | {
      readonly type: "open";
      readonly name: string;
      readonly attrs: readonly XmlAttribute[];
      /** Written as `<name/>`, so no closing tag follows. */
      readonly empty: boolean;
    }
  | { readonly type: "close"; readonly name: string }
  /** Text, with its character references decoded. */
  | { readonly type: "text"; readonly text: string };

const NAMED: Readonly<Record<string, string>> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: "\u00A0",
};

/** Text with its character references decoded: the five of XML, `&nbsp;`, and numbered ones. */
export const decodeEntities = (text: string): string => {
  let out = "";
  let copied = 0;
  let from = 0;
  for (;;) {
    const amp = text.indexOf("&", from);
    if (amp === -1) break;
    from = amp + 1;
    const semi = text.indexOf(";", amp + 1);
    // A reference is short; a lone `&` stays as it is.
    if (semi === -1 || semi - amp > 10) continue;
    const name = text.slice(amp + 1, semi);
    let value: string | undefined;
    if (name.startsWith("#x") || name.startsWith("#X")) {
      value = codePoint(Number.parseInt(name.slice(2), 16), name.slice(2), 16);
    } else if (name.startsWith("#")) {
      value = codePoint(Number.parseInt(name.slice(1), 10), name.slice(1), 10);
    } else {
      value = NAMED[name];
    }
    if (value === undefined) continue;
    out += text.slice(copied, amp) + value;
    copied = from = semi + 1;
  }
  return out + text.slice(copied);
};

/** The character of a numbered reference, or undefined when its digits are not all digits. */
const codePoint = (value: number, digits: string, base: 10 | 16): string | undefined => {
  if (digits === "" || value.toString(base) !== digits.toLowerCase().replace(/^0+(?=.)/, "")) {
    return undefined;
  }
  const invalid = value === 0 || value > 0x10ffff || (value >= 0xd800 && value <= 0xdfff);
  return invalid ? "\uFFFD" : String.fromCodePoint(value);
};

/** Text written for the inside of an element: `&`, `<` and `>` as references. */
export const escapeText = (text: string): string =>
  text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

/** Text written for the inside of a quoted attribute. */
export const escapeAttribute = (text: string): string => escapeText(text).replaceAll('"', "&quot;");

const isNameStart = (ch: string | undefined): boolean =>
  ch !== undefined &&
  ((ch >= "a" && ch <= "z") || (ch >= "A" && ch <= "Z") || ch === "_" || ch === ":");

const isNameChar = (ch: string | undefined): boolean =>
  isNameStart(ch) || (ch !== undefined && ((ch >= "0" && ch <= "9") || ch === "-" || ch === "."));

const isBlank = (ch: string | undefined): boolean =>
  ch === " " || ch === "\t" || ch === "\n" || ch === "\r" || ch === "\f";

/** Whether a whole text is a name of XML: a letter, `_` or `:` first, then those, digits, `-` or `.`. */
export const isXmlName = (text: string): boolean => {
  if (!isNameStart(text[0])) return false;
  for (let index = 1; index < text.length; index++) if (!isNameChar(text[index])) return false;
  return true;
};

/**
 * The attributes and the end of a tag that starts at `from`, just after its name. Returns the
 * index after `>`, or -1 when the text ends first.
 */
const readAttributes = (
  xml: string,
  from: number,
  attrs: XmlAttribute[],
): { end: number; empty: boolean } => {
  let at = from;
  for (;;) {
    while (isBlank(xml[at])) at++;
    const ch = xml[at];
    if (ch === undefined) return { end: -1, empty: false };
    if (ch === ">") return { end: at + 1, empty: false };
    if (ch === "/" && xml[at + 1] === ">") return { end: at + 2, empty: true };
    const nameStart = at;
    while (at < xml.length && !isBlank(xml[at]) && !"=>/".includes(xml[at] ?? "")) at++;
    if (at === nameStart) {
      // A stray `/` or `=`: skipped.
      at++;
      continue;
    }
    const name = xml.slice(nameStart, at);
    while (isBlank(xml[at])) at++;
    if (xml[at] !== "=") {
      attrs.push([name, ""]);
      continue;
    }
    at++;
    while (isBlank(xml[at])) at++;
    const quote = xml[at];
    if (quote === '"' || quote === "'") {
      const close = xml.indexOf(quote, at + 1);
      if (close === -1) return { end: -1, empty: false };
      attrs.push([name, decodeEntities(xml.slice(at + 1, close))]);
      at = close + 1;
    } else {
      const valueStart = at;
      while (at < xml.length && !isBlank(xml[at]) && xml[at] !== ">") at++;
      attrs.push([name, decodeEntities(xml.slice(valueStart, at))]);
    }
  }
};

/**
 * The tokens of a text of XML. Comments, processing instructions and a doctype are left out, and
 * a CDATA section is text. A `<` that starts no tag is text, and a tag the text ends inside is
 * dropped with the rest of the text.
 */
export const tokenizeXml = (xml: string): XmlToken[] => {
  const tokens: XmlToken[] = [];
  let at = 0;
  const pushText = (text: string): void => {
    if (text === "") return;
    const last = tokens.at(-1);
    if (last?.type === "text") tokens[tokens.length - 1] = { type: "text", text: last.text + text };
    else tokens.push({ type: "text", text });
  };
  while (at < xml.length) {
    const lt = xml.indexOf("<", at);
    if (lt === -1) {
      pushText(decodeEntities(xml.slice(at)));
      break;
    }
    pushText(decodeEntities(xml.slice(at, lt)));
    if (xml.startsWith("<!--", lt)) {
      const end = xml.indexOf("-->", lt + 4);
      at = end === -1 ? xml.length : end + 3;
    } else if (xml.startsWith("<![CDATA[", lt)) {
      const end = xml.indexOf("]]>", lt + 9);
      pushText(xml.slice(lt + 9, end === -1 ? xml.length : end));
      at = end === -1 ? xml.length : end + 3;
    } else if (xml[lt + 1] === "?" || xml[lt + 1] === "!") {
      const end = xml.indexOf(">", lt + 2);
      at = end === -1 ? xml.length : end + 1;
    } else if (xml[lt + 1] === "/") {
      const end = xml.indexOf(">", lt + 2);
      if (end === -1) break;
      tokens.push({ type: "close", name: xml.slice(lt + 2, end).trim() });
      at = end + 1;
    } else if (isNameStart(xml[lt + 1])) {
      let nameEnd = lt + 1;
      while (isNameChar(xml[nameEnd])) nameEnd++;
      const attrs: XmlAttribute[] = [];
      const { end, empty } = readAttributes(xml, nameEnd, attrs);
      if (end === -1) break;
      tokens.push({ type: "open", name: xml.slice(lt + 1, nameEnd), attrs, empty });
      at = end;
    } else {
      pushText("<");
      at = lt + 1;
    }
  }
  return tokens;
};

/** The elements of HTML that have no content and no closing tag. */
const VOID = new Set(["br", "hr", "img", "wbr"]);

/**
 * The text of tokens, as HTML reads it when it is inside an `<svg>` of a page: every element that
 * is not void is closed with a tag of its own, because inside a `foreignObject` HTML does not read
 * `<div/>` as an empty element.
 */
export const serializeXml = (tokens: readonly XmlToken[]): string => {
  let out = "";
  for (const token of tokens) {
    if (token.type === "text") {
      out += escapeText(token.text);
    } else if (token.type === "close") {
      // HTML reads `</br>` as one more line break.
      if (!VOID.has(token.name)) out += `</${token.name}>`;
    } else {
      const attrs = token.attrs.map(([name, value]) => ` ${name}="${escapeAttribute(value)}"`);
      if (VOID.has(token.name)) out += `<${token.name}${attrs.join("")}/>`;
      else out += `<${token.name}${attrs.join("")}>${token.empty ? `</${token.name}>` : ""}`;
    }
  }
  return out;
};
