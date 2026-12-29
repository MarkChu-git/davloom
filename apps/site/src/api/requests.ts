import openApi from "./openapi.json";
import type { Operation } from "./spec";

// The example request of an operation in the languages a reader is likely to call the API from:
// curl, JavaScript, Python and Go, as the code usages of Fumadocs' OpenAPI pages
// (`fumadocs-openapi/src/requests/generators`, MIT) write them. Each reads the instance's address
// from `DAVLOOM_URL`; curl sends the cookie jar that signing in wrote, the others the value of the
// session cookie from `DAVLOOM_SESSION`, under the name the address calls for (`SECURE_PREFIX`).

/** A language an example request is written in. */
export type RequestLanguage = "curl" | "js" | "python" | "go";

export interface RequestSample {
  readonly language: RequestLanguage;
  /** The name of the language on its tab. */
  readonly label: string;
  /** The language the code block highlights it as. */
  readonly highlight: "bash" | "js" | "python" | "go";
  readonly code: string;
}

/** What every example of an operation says: the call, without the syntax of a language. */
export interface RequestData {
  readonly method: string;
  /**
   * The path with its parameters as `<name>`, and the query parameters the example gives a value
   * or the operation requires.
   */
  readonly path: string;
  /** True when the request carries the session cookie. */
  readonly session: boolean;
  /**
   * True for a request that changes something: the server takes one only with an `origin` header
   * naming the instance and a JSON content type, even when it has no body.
   */
  readonly write: boolean;
  /** The JSON body, or `undefined` for a request with none. */
  readonly body: unknown;
}

/**
 * The name of the session cookie, as the OpenAPI document's security scheme `session` gives it.
 * The examples and the page say this name; the document is where it is decided.
 */
export const SESSION_COOKIE: string = openApi.components.securitySchemes.session.name;

/** The call an operation's examples make. */
export const requestOf = (operation: Operation): RequestData => {
  const query = operation.queryParameters
    .filter(({ name, required }) => required || Object.hasOwn(operation.exampleQuery, name))
    .map(({ name }) => `${name}=${operation.exampleQuery[name] ?? `<${name}>`}`)
    .join("&");
  return {
    method: operation.method,
    path: `${operation.path.replace(/\{([^}]+)\}/g, "<$1>")}${query === "" ? "" : `?${query}`}`,
    session: !operation.isPublic,
    write: operation.method !== "GET",
    body: operation.body?.example,
  };
};

/**
 * Better Auth names the session cookie with the `__Secure-` prefix when the instance's address is
 * `https://` (a secure cookie), and with the scheme's name alone on `http://`. Each example picks
 * the name from `DAVLOOM_URL` as the server does from its own address.
 */
export const SECURE_PREFIX = "__Secure-";

/** Every line after the first moved right by `by`. */
const indentRest = (text: string, by: string): string => text.replaceAll("\n", `\n${by}`);

/** A surrogate that is not half of a pair: UTF-8 has no form for it and sends U+FFFD. */
const LONE_SURROGATE = /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/u;

const hex = (code: number, width: number): string => code.toString(16).padStart(width, "0");

/** A shell word in single quotes, which take every character as it is but the quote itself. */
export const shellSingle = (text: string): string => `'${text.replaceAll("'", `'\\''`)}'`;

/**
 * The address of a request as one shell word: the instance's address from `DAVLOOM_URL`, then the
 * path. A path with nothing the shell reads in double quotes stays in them, as it always read;
 * any other is put in single quotes after the variable.
 */
export const shellUrl = (path: string): string =>
  // A letter, digit or underscore first would read as part of the variable's name.
  /^(?:[^\w"$`\\!][^"$`\\!]*)?$/.test(path)
    ? `"$DAVLOOM_URL${path}"`
    : `"$DAVLOOM_URL"${shellSingle(path)}`;

/** A JavaScript template literal of the instance's address and the path. */
export const jsUrl = (path: string): string =>
  `\`\${process.env.DAVLOOM_URL}${path.replace(/[`\\\r]|\$(?=\{)/g, (char) => (char === "\r" ? "\\r" : `\\${char}`))}\``;

/** A string literal JavaScript reads as the text: JSON's, which every engine since ES2019 reads. */
const jsString = (text: string): string => JSON.stringify(text);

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

/** The request as a curl command: the session cookie, and the origin a write must send. */
const curl = (data: RequestData): string => {
  const lines = [`curl ${data.method === "GET" ? "" : `-X ${data.method} `}${shellUrl(data.path)}`];
  if (data.session) lines.push("-b jar.txt");
  if (data.write) {
    lines.push(`-H "origin: $DAVLOOM_URL"`, "-H 'content-type: application/json'");
  }
  if (data.body !== undefined) {
    lines.push(`-d ${shellSingle(JSON.stringify(data.body, null, 2))}`);
  }
  return lines.join(" \\\n  ");
};

const javascript = (data: RequestData): string => {
  const headers: string[] = [];
  if (data.session) headers.push("cookie: `${cookie}=${process.env.DAVLOOM_SESSION}`,");
  if (data.write) {
    headers.push("origin: process.env.DAVLOOM_URL,", `"content-type": "application/json",`);
  }
  const options = [`method: ${jsString(data.method)},`];
  if (headers.length > 0) options.push(`headers: {\n    ${headers.join("\n    ")}\n  },`);
  if (data.body !== undefined) {
    options.push(`body: JSON.stringify(${indentRest(JSON.stringify(data.body, null, 2), "  ")}),`);
  }
  const lines = [`const url = ${jsUrl(data.path)};`];
  if (data.session) {
    lines.push(
      `// On an https:// address the server names the cookie with the ${SECURE_PREFIX} prefix.`,
      `const cookie = (process.env.DAVLOOM_URL.startsWith("https://") ? ${jsString(SECURE_PREFIX)} : "") + ${jsString(SESSION_COOKIE)};`,
    );
  }
  lines.push(
    `const response = await fetch(url, {\n  ${options.join("\n  ")}\n});`,
    "console.log(response.status, await response.text());",
  );
  return lines.join("\n");
};

/** A JSON value as a Python literal (Fumadocs' `generatePythonObject`). */
export const pythonValue = (value: unknown): string => {
  if (value === null) return "None";
  if (typeof value === "boolean") return value ? "True" : "False";
  if (typeof value === "string") return pythonString(value);
  if (typeof value === "number") return String(value);
  if (Array.isArray(value)) return `[${value.map(pythonValue).join(", ")}]`;
  // A JSON example holds nothing else; anything else would not be Python.
  if (typeof value !== "object" || value === null) throw new Error(`Not JSON: a ${typeof value}`);
  const entries = Object.entries(value);
  if (entries.length === 0) return "{}";
  const lines = entries.map(
    ([key, item]) => `    ${pythonString(key)}: ${indentRest(pythonValue(item), "    ")},`,
  );
  return `{\n${lines.join("\n")}\n}`;
};

const python = (data: RequestData): string => {
  const options = [pythonString(data.method), "url"];
  if (data.session) options.push(`cookies={cookie: os.environ["DAVLOOM_SESSION"]}`);
  if (data.write) {
    // `json=` sends the content type with a body; a write without one has to name it.
    const type = data.body === undefined ? `, "content-type": "application/json"` : "";
    options.push(`headers={"origin": base${type}}`);
  }
  if (data.body !== undefined) {
    options.push(`json=${indentRest(pythonValue(data.body), "    ")}`);
  }
  const lines = [
    "import os",
    "",
    "import requests",
    "",
    'base = os.environ["DAVLOOM_URL"]',
    `url = base + ${pythonString(data.path)}`,
  ];
  if (data.session) {
    lines.push(
      `# On an https:// address the server names the cookie with the ${SECURE_PREFIX} prefix.`,
      `cookie = (${pythonString(SECURE_PREFIX)} if base.startswith("https://") else "") + ${pythonString(SESSION_COOKIE)}`,
    );
  }
  lines.push(
    `response = requests.request(\n    ${options.join(",\n    ")},\n)`,
    "print(response.status_code, response.text)",
  );
  return lines.join("\n");
};

const go = (data: RequestData): string => {
  const imports = ["fmt", "io", "net/http", "os"];
  if (data.body !== undefined || data.session) imports.push("strings");
  const statements = ['base := os.Getenv("DAVLOOM_URL")', `url := base + ${goQuoted(data.path)}`];
  if (data.body !== undefined) {
    statements.push(`body := strings.NewReader(${goString(JSON.stringify(data.body, null, 2))})`);
  }
  statements.push(
    `req, err := http.NewRequest(${goQuoted(data.method)}, url, ${data.body === undefined ? "nil" : "body"})`,
    "if err != nil {\n\t\tpanic(err)\n\t}",
  );
  if (data.session) {
    statements.push(
      `// On an https:// address the server names the cookie with the ${SECURE_PREFIX} prefix.`,
      `cookie := ${goQuoted(SESSION_COOKIE)}`,
      `if strings.HasPrefix(base, "https://") {\n\t\tcookie = ${goQuoted(SECURE_PREFIX)} + cookie\n\t}`,
      'req.Header.Add("Cookie", cookie+"="+os.Getenv("DAVLOOM_SESSION"))',
    );
  }
  if (data.write) {
    statements.push(
      'req.Header.Add("Origin", base)',
      'req.Header.Add("Content-Type", "application/json")',
    );
  }
  statements.push(
    "res, err := http.DefaultClient.Do(req)",
    "if err != nil {\n\t\tpanic(err)\n\t}",
    "defer res.Body.Close()",
    "answer, _ := io.ReadAll(res.Body)",
    "fmt.Println(res.Status, string(answer))",
  );
  return [
    "package main",
    "",
    `import (\n${imports.map((name) => `\t"${name}"`).join("\n")}\n)`,
    "",
    `func main() {\n\t${statements.join("\n\t")}\n}`,
  ].join("\n");
};

/** The example request of an operation in every language, curl first. */
export const requestSamples = (operation: Operation): readonly RequestSample[] => {
  const data = requestOf(operation);
  return [
    { language: "curl", label: "curl", highlight: "bash", code: curl(data) },
    { language: "js", label: "JavaScript", highlight: "js", code: javascript(data) },
    { language: "python", label: "Python", highlight: "python", code: python(data) },
    { language: "go", label: "Go", highlight: "go", code: go(data) },
  ];
};

/** The example request of an operation as a curl command. */
export const curlOf = (operation: Operation): string => curl(requestOf(operation));
