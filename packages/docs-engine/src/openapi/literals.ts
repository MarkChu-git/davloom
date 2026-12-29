// Text as a literal of each language an example request is written in, and as an expression that
// joins literals with values read from the environment. Every literal reads back as the text it
// was made from: the tests run them through the languages themselves.

/** A value the reader's environment holds, such as a key, by the variable's name. */
export interface Env {
  readonly env: string;
}
/** The address the API is at, which each language's example keeps in a variable of its own. */
export const BASE = { base: true } as const;
/** A text of an example: literals, values of the environment and the API's address, in a row. */
export type Text = readonly (string | Env | typeof BASE)[];

const isEnv = (part: Text[number]): part is Env => typeof part === "object" && "env" in part;

/** The text with its empty literals gone and the neighbouring ones joined. */
const joined = (text: Text): Text => {
  const parts: Text[number][] = [];
  for (const part of text) {
    const last = parts.at(-1);
    if (part === "") continue;
    if (typeof part === "string" && typeof last === "string") parts[parts.length - 1] = last + part;
    else parts.push(part);
  }
  return parts;
};

/** The text with the API's address written out, for a language that needs no variable for it. */
export const withBase = (text: Text, base: string | Env): Text =>
  joined(text.map((part) => (typeof part === "object" && "base" in part ? base : part)));

/** A media type that is JSON, such as `application/json` or `application/problem+json`. */
export const JSON_TYPE = /^application\/(?:[\w.+-]+\+)?json(?:\s*;.*)?$/i;

/** Every line after the first moved right by `by`. */
export const indentRest = (text: string, by: string): string => text.replaceAll("\n", `\n${by}`);

const hex = (code: number, width: number): string => code.toString(16).padStart(width, "0");

/** A surrogate that is not half of a pair: UTF-8 has no form for it and sends U+FFFD. */
const LONE_SURROGATE = /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/u;

/** A text as a part of an address or a cookie, percent-encoded. */
export const encoded = (text: string): string =>
  encodeURIComponent(text.replace(new RegExp(LONE_SURROGATE.source, "gu"), "\ufffd"));

// --- The shell --------------------------------------------------------------------------------

/** A shell word in single quotes, which take every character as it is but the quote itself. */
export const shellSingle = (text: string): string => `'${text.replaceAll("'", `'\\''`)}'`;

/**
 * A text as one shell word: in double quotes when it reads variables and holds nothing else the
 * shell reads there, in single quotes when it reads none, and in both, one after the other, else.
 */
export const shellText = (text: Text): string => {
  const parts = joined(text).filter((part) => typeof part === "string" || isEnv(part));
  if (parts.length === 0) return "''";
  if (parts.every((part) => typeof part === "string")) return shellSingle(parts.join(""));
  const isPlain = parts.every(
    (part, index) =>
      isEnv(part) ||
      // A letter, digit or underscore after a variable would read as part of its name.
      (!/["$`\\!]/.test(part) && (index === 0 || !/^\w/.test(part))),
  );
  if (isPlain) return `"${parts.map((part) => (isEnv(part) ? `$${part.env}` : part)).join("")}"`;
  return parts.map((part) => (isEnv(part) ? `"$${part.env}"` : shellSingle(part))).join("");
};

// --- JavaScript ------------------------------------------------------------------------------

/** A string literal JavaScript reads as the text: JSON's, which every engine since ES2019 reads. */
export const jsString = (text: string): string => JSON.stringify(text);

const jsTemplate = (text: string): string =>
  text.replace(/[`\\\r]|\$(?=\{)/g, (char) => (char === "\r" ? "\\r" : `\\${char}`));

/** A text as what stands between the backquotes of a template. */
export const jsInTemplate = (parts: Text): string =>
  parts
    .map((part, index) => {
      if (typeof part !== "string") return isEnv(part) ? `\${process.env.${part.env}}` : "";
      const literal = jsTemplate(part);
      // A `$` that ends a literal would join the `{` of the value after it.
      return literal.endsWith("$") && index < parts.length - 1
        ? `${literal.slice(0, -1)}\\$`
        : literal;
    })
    .join("");

/** A text as a JavaScript expression: a string, a variable of the environment, or a template. */
export const jsText = (text: Text): string => {
  const parts = joined(text).filter((part) => typeof part === "string" || isEnv(part));
  const [only] = parts;
  if (only === undefined) return '""';
  if (parts.length === 1) return isEnv(only) ? `process.env.${only.env}` : jsString(only);
  return `\`${jsInTemplate(parts)}\``;
};

/** A property's name in an object literal: as it is when it can be, quoted otherwise. */
export const jsKey = (name: string): string => {
  // Written any other way, this name sets the object's prototype.
  if (name === "__proto__") return '["__proto__"]';
  return /^[A-Za-z_$][\w$]*$/.test(name) ? name : jsString(name);
};

/** A JSON value as a JavaScript literal: its JSON, over several lines. */
export const jsValue = (value: unknown): string =>
  JSON.stringify(value, null, 2).replace(/^( *)"__proto__":/gm, '$1["__proto__"]:');

// --- Python ----------------------------------------------------------------------------------

/**
 * A Python string literal of the text: printable ASCII as it is, every other character as an
 * escape, so the literal reads the same whatever the file's encoding.
 */
export const pythonString = (text: string): string => {
  let literal = "";
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    const char = text.charAt(index);
    if (char === '"' || char === "\\") literal += `\\${char}`;
    else if (code >= 0x20 && code < 0x7f) literal += char;
    else if (code < 0x100) literal += `\\x${hex(code, 2)}`;
    // A pair of surrogates is one character, written whole; a lone one stays as JavaScript has it.
    else if (code >= 0xd800 && code < 0xdc00 && /[\udc00-\udfff]/.test(text.charAt(index + 1))) {
      literal += `\\U${hex(text.codePointAt(index) ?? 0, 8)}`;
      index += 1;
    } else literal += `\\u${hex(code, 4)}`;
  }
  return `"${literal}"`;
};

/** A JSON value as a Python literal (Fumadocs' `generatePythonObject`). */
export const pythonValue = (value: unknown): string => {
  if (value === null) return "None";
  if (typeof value === "boolean") return value ? "True" : "False";
  if (typeof value === "string") return pythonString(value);
  if (typeof value === "number") return String(value);
  if (Array.isArray(value)) return `[${value.map(pythonValue).join(", ")}]`;
  // A JSON example holds nothing else; anything else would not be Python.
  if (typeof value !== "object") throw new Error(`Not JSON: a ${typeof value}`);
  const entries = Object.entries(value);
  if (entries.length === 0) return "{}";
  const lines = entries.map(
    ([key, item]) => `    ${pythonString(key)}: ${indentRest(pythonValue(item), "    ")},`,
  );
  return `{\n${lines.join("\n")}\n}`;
};

/** A text as a Python expression, with the API's address in the variable `base`. */
export const pythonText = (text: Text): string =>
  joined(text)
    .map((part) => {
      if (typeof part === "string") return pythonString(part);
      return isEnv(part) ? `os.environ[${pythonString(part.env)}]` : "base";
    })
    .join(" + ") || '""';

// --- Go --------------------------------------------------------------------------------------

/**
 * A quoted Go string literal of the text as the request sends it (UTF-8, a lone surrogate as
 * U+FFFD): printable ASCII as it is, every other character as an escape.
 */
export const goQuoted = (text: string): string => {
  let literal = "";
  for (const char of text) {
    const point = char.codePointAt(0) ?? 0;
    // A string iterates a lone surrogate on its own; it goes as UTF-8 sends it.
    const code = point >= 0xd800 && point < 0xe000 ? 0xfffd : point;
    if (char === '"' || char === "\\") literal += `\\${char}`;
    else if (code >= 0x20 && code < 0x7f) literal += char;
    else if (code < 0x80) literal += `\\x${hex(code, 2)}`;
    else if (code < 0x10000) literal += `\\u${hex(code, 4)}`;
    else literal += `\\U${hex(code, 8)}`;
  }
  return `"${literal}"`;
};

/**
 * A Go string literal for a body of several lines: a raw string when the text can be one (no
 * backquote, no carriage return, which a raw string drops, no other control character or BOM,
 * which Go refuses in its source, and well formed), a quoted one else.
 */
export const goString = (text: string): string =>
  // eslint-disable-next-line no-control-regex -- the control characters Go refuses in its source
  /[`\u0000-\u0008\u000b-\u001f\u007f\ufeff]/.test(text) || LONE_SURROGATE.test(text)
    ? goQuoted(text)
    : `\`${text}\``;

/** A text as a Go expression, with the API's address in the variable `base`. */
export const goText = (text: Text, plus = "+"): string =>
  joined(text)
    .map((part) => {
      if (typeof part === "string") return goQuoted(part);
      return isEnv(part) ? `os.Getenv(${goQuoted(part.env)})` : "base";
    })
    .join(plus) || '""';

/** Whether a text reads the environment, given what the API's address is. */
export const readsEnv = (text: Text): boolean => text.some(isEnv);
