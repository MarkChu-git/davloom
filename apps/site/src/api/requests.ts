import openApi from "./openapi.json";
import type { Operation } from "./spec";

// The example request of an operation in the languages a reader is likely to call the API from:
// curl, JavaScript, Python and Go, as the code usages of Fumadocs' OpenAPI pages
// (`fumadocs-openapi/src/requests/generators`, MIT) write them. Each reads the instance's address
// from `DAVLOOM_URL`; curl sends the cookie jar that signing in wrote, the others the value of the
// session cookie from `DAVLOOM_SESSION`.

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
  /** The path with its parameters as `<name>`, and the required query parameters. */
  readonly path: string;
  /** True when the request carries the session cookie. */
  readonly session: boolean;
  /** True when the request sends the `origin` header a write must send. */
  readonly origin: boolean;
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
    .filter((parameter) => parameter.required)
    .map((parameter) => `${parameter.name}=<${parameter.name}>`)
    .join("&");
  return {
    method: operation.method,
    path: `${operation.path.replace(/\{([^}]+)\}/g, "<$1>")}${query === "" ? "" : `?${query}`}`,
    session: !operation.isPublic,
    origin: operation.method !== "GET",
    body: operation.body?.example,
  };
};

/** A string in double quotes, escaped as JSON escapes it, which Python and Go read the same way. */
const quoted = (text: string): string => JSON.stringify(text);

/** Every line after the first moved right by `by`. */
const indentRest = (text: string, by: string): string => text.replaceAll("\n", `\n${by}`);

/** The request as a curl command: the session cookie, and the origin a write must send. */
const curl = (data: RequestData): string => {
  const lines = [
    `curl ${data.method === "GET" ? "" : `-X ${data.method} `}"$DAVLOOM_URL${data.path}"`,
  ];
  if (data.session) lines.push("-b jar.txt");
  if (data.origin) lines.push(`-H "origin: $DAVLOOM_URL"`);
  if (data.body !== undefined) {
    lines.push("-H 'content-type: application/json'", `-d '${JSON.stringify(data.body, null, 2)}'`);
  }
  return lines.join(" \\\n  ");
};

const javascript = (data: RequestData): string => {
  const headers: string[] = [];
  if (data.session) {
    headers.push(`cookie: \`${SESSION_COOKIE}=\${process.env.DAVLOOM_SESSION}\`,`);
  }
  if (data.origin) headers.push("origin: process.env.DAVLOOM_URL,");
  if (data.body !== undefined) headers.push(`"content-type": "application/json",`);
  const options = [`method: ${quoted(data.method)},`];
  if (headers.length > 0) options.push(`headers: {\n    ${headers.join("\n    ")}\n  },`);
  if (data.body !== undefined) {
    options.push(`body: JSON.stringify(${indentRest(JSON.stringify(data.body, null, 2), "  ")}),`);
  }
  return [
    `const url = \`\${process.env.DAVLOOM_URL}${data.path}\`;`,
    `const response = await fetch(url, {\n  ${options.join("\n  ")}\n});`,
    "console.log(response.status, await response.text());",
  ].join("\n");
};

/** A JSON value as a Python literal (Fumadocs' `generatePythonObject`). */
export const pythonValue = (value: unknown): string => {
  if (value === null) return "None";
  if (typeof value === "boolean") return value ? "True" : "False";
  if (typeof value === "string") return quoted(value);
  if (typeof value === "number") return String(value);
  if (Array.isArray(value)) return `[${value.map(pythonValue).join(", ")}]`;
  // A JSON example holds nothing else; anything else would not be Python.
  if (typeof value !== "object" || value === null) throw new Error(`Not JSON: a ${typeof value}`);
  const entries = Object.entries(value);
  if (entries.length === 0) return "{}";
  const lines = entries.map(
    ([key, item]) => `    ${quoted(key)}: ${indentRest(pythonValue(item), "    ")},`,
  );
  return `{\n${lines.join("\n")}\n}`;
};

const python = (data: RequestData): string => {
  const options = [quoted(data.method), "url"];
  if (data.session) {
    options.push(`cookies={${quoted(SESSION_COOKIE)}: os.environ["DAVLOOM_SESSION"]}`);
  }
  if (data.origin) options.push(`headers={"origin": os.environ["DAVLOOM_URL"]}`);
  if (data.body !== undefined) {
    options.push(`json=${indentRest(pythonValue(data.body), "    ")}`);
  }
  return [
    "import os",
    "",
    "import requests",
    "",
    `url = os.environ["DAVLOOM_URL"] + ${quoted(data.path)}`,
    `response = requests.request(\n    ${options.join(",\n    ")},\n)`,
    "print(response.status_code, response.text)",
  ].join("\n");
};

/** A Go string literal: a raw string when the text has no backquote, a quoted one otherwise. */
export const goString = (text: string): string =>
  text.includes("`") ? quoted(text) : `\`${text}\``;

const go = (data: RequestData): string => {
  const imports = ["fmt", "io", "net/http", "os"];
  const body: string[] = [];
  if (data.body !== undefined) {
    imports.push("strings");
    body.push(`body := strings.NewReader(${goString(JSON.stringify(data.body, null, 2))})`);
  }
  const statements = [
    `url := os.Getenv("DAVLOOM_URL") + ${quoted(data.path)}`,
    ...body,
    `req, err := http.NewRequest(${quoted(data.method)}, url, ${data.body === undefined ? "nil" : "body"})`,
    "if err != nil {\n\t\tpanic(err)\n\t}",
  ];
  if (data.session) {
    statements.push(
      `req.Header.Add("Cookie", ${quoted(`${SESSION_COOKIE}=`)}+os.Getenv("DAVLOOM_SESSION"))`,
    );
  }
  if (data.origin) statements.push(`req.Header.Add("Origin", os.Getenv("DAVLOOM_URL"))`);
  if (data.body !== undefined) {
    statements.push(`req.Header.Add("Content-Type", "application/json")`);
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
    `import (\n${imports.map((name) => `\t${quoted(name)}`).join("\n")}\n)`,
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
