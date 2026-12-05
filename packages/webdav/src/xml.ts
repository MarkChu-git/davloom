import { SaxesParser } from "saxes";

// Request bodies are parsed with saxes, which expands no entities but the five predefined ones and
// fetches nothing. A document type declaration is refused outright, and limits on size, depth and
// element count keep a hostile body from exhausting the Worker (PRD §12).

export const DAV = "DAV:";
export const XML_NAMESPACE = "http://www.w3.org/XML/1998/namespace";

export interface XmlAttribute {
  readonly ns: string;
  readonly local: string;
  readonly value: string;
}

export interface XmlElement {
  readonly ns: string;
  readonly local: string;
  readonly attributes: readonly XmlAttribute[];
  readonly children: readonly XmlNode[];
}

export type XmlNode = XmlElement | string;

export const XML_LIMITS = { bytes: 1024 * 1024, depth: 64, elements: 20_000 } as const;

export class XmlError extends Error {}

interface Building {
  ns: string;
  local: string;
  attributes: XmlAttribute[];
  children: XmlNode[];
}

/** Parses one XML document. Throws XmlError on malformed input or a limit. */
export const parseXml = (
  text: string,
  limits: {
    readonly bytes: number;
    readonly depth: number;
    readonly elements: number;
  } = XML_LIMITS,
): XmlElement => {
  if (text.length > limits.bytes) throw new XmlError("body too large");
  const parser = new SaxesParser({ xmlns: true, position: false });
  const stack: Building[] = [];
  let root: Building | undefined;
  let elements = 0;
  let failure: string | undefined;

  parser.on("error", (error) => {
    failure ??= error.message;
  });
  parser.on("doctype", () => {
    failure ??= "document type declarations are not allowed";
  });
  parser.on("opentag", (tag) => {
    elements += 1;
    if (elements > limits.elements || stack.length >= limits.depth) {
      failure ??= "document too complex";
      return;
    }
    const element: Building = {
      ns: tag.uri,
      local: tag.local,
      attributes: Object.values(tag.attributes)
        .filter((a) => a.prefix !== "xmlns" && a.name !== "xmlns")
        .map((a) => ({ ns: a.uri, local: a.local, value: a.value })),
      children: [],
    };
    const parent = stack.at(-1);
    if (parent) parent.children.push(element);
    else root = element;
    stack.push(element);
  });
  parser.on("closetag", () => {
    stack.pop();
  });
  const onText = (content: string) => {
    const parent = stack.at(-1);
    if (parent) parent.children.push(content);
  };
  parser.on("text", onText);
  parser.on("cdata", onText);

  try {
    parser.write(text).close();
  } catch (error) {
    failure ??= error instanceof Error ? error.message : "malformed XML";
  }
  if (failure !== undefined || !root) throw new XmlError(failure ?? "no root element");
  return root;
};

export const isElement = (node: XmlNode): node is XmlElement => typeof node !== "string";

export const childElements = (element: XmlElement): XmlElement[] =>
  element.children.filter(isElement);

export const findChild = (element: XmlElement, ns: string, local: string) =>
  childElements(element).find((child) => child.ns === ns && child.local === local);

export const textOf = (element: XmlElement): string =>
  element.children.map((child) => (isElement(child) ? textOf(child) : child)).join("");

/** Clark notation: `{namespace}local`. */
export const clark = (ns: string, local: string) => `{${ns}}${local}`;

export const parseClark = (name: string): { ns: string; local: string } => {
  // A namespace name may hold `}`; a local name, an XML name, never does.
  const close = name.lastIndexOf("}");
  return { ns: name.slice(1, close), local: name.slice(close + 1) };
};

// XML 1.0 has no way to write a C0 control other than tab, LF and CR, U+FFFE, U+FFFF or a lone
// surrogate, not even as a character reference. A name from a store may hold any of them, and one
// such name would make the whole multistatus unparseable, so they read as U+FFFD instead.
// oxlint-disable-next-line no-control-regex
const NOT_XML_CHARACTER = /[\u{0}-\u{8}\u{B}\u{C}\u{E}-\u{1F}\u{FFFE}\u{FFFF}\u{D800}-\u{DFFF}]/gu;

// A CR is written as a character reference, or a reader would turn it into LF.
export const escapeText = (text: string): string =>
  text
    .replace(NOT_XML_CHARACTER, "\u{FFFD}")
    .replace(/[&<>\r]/g, (c) =>
      c === "&" ? "&amp;" : c === "<" ? "&lt;" : c === ">" ? "&gt;" : "&#13;",
    );

export const escapeAttribute = (text: string): string =>
  escapeText(text)
    .replace(/"/g, "&quot;")
    .replace(/\r/g, "&#13;")
    .replace(/\n/g, "&#10;")
    .replace(/\t/g, "&#9;");

/**
 * Serializes an element so that it stands alone: it declares its own default namespace, and each
 * descendant declares its namespace where it differs from its parent's. `inheritedDefault` is the
 * default namespace in scope where the element is written.
 */
export const serializeElement = (element: XmlElement, inheritedDefault = ""): string => {
  // An element in the XML namespace takes the `xml` prefix, which is bound by definition; the
  // namespace may not be a default namespace or be declared for another prefix.
  const inXml = element.ns === XML_NAMESPACE;
  const name = inXml ? `xml:${element.local}` : element.local;
  let declarations =
    inXml || element.ns === inheritedDefault ? "" : ` xmlns="${escapeAttribute(element.ns)}"`;
  let attributes = "";
  element.attributes.forEach((attribute, index) => {
    if (attribute.ns === "") {
      attributes += ` ${attribute.local}="${escapeAttribute(attribute.value)}"`;
    } else if (attribute.ns === XML_NAMESPACE) {
      // The `xml` prefix is bound by definition and may not be declared for another prefix.
      attributes += ` xml:${attribute.local}="${escapeAttribute(attribute.value)}"`;
    } else {
      declarations += ` xmlns:a${index}="${escapeAttribute(attribute.ns)}"`;
      attributes += ` a${index}:${attribute.local}="${escapeAttribute(attribute.value)}"`;
    }
  });
  const inner = element.children
    .map((child) =>
      isElement(child)
        ? serializeElement(child, inXml ? inheritedDefault : element.ns)
        : escapeText(child),
    )
    .join("");
  const open = `${name}${declarations}${attributes}`;
  return inner === "" ? `<${open}/>` : `<${open}>${inner}</${name}>`;
};
