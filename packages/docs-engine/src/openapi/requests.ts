import {
  BASE,
  goQuoted,
  goString,
  goText,
  encoded,
  indentRest,
  jsInTemplate,
  jsKey,
  jsString,
  jsText,
  jsValue,
  pythonString,
  pythonText,
  pythonValue,
  readsEnv,
  shellSingle,
  shellText,
  withBase,
  type Env,
  type Text,
} from "./literals";
import type { OpenApiReference, Operation } from "./reference";
import { textOf, type Field, type Schema } from "./schema";

// The example request of an operation in the languages a reader is likely to call an API from:
// curl, JavaScript, Python and Go, as the code usages of Fumadocs' OpenAPI pages
// (`fumadocs-openapi/src/requests/generators`, MIT) write them. Secrets come from the reader's
// environment, never from the page.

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

/** How a call says who makes it, for one security scheme of the document. */
export type RequestAuth =
  | { readonly in: "header" | "query"; readonly name: string; readonly value: Text }
  | { readonly in: "basic"; readonly user: Env; readonly password: Env }
  | {
      readonly in: "cookie";
      readonly name: string;
      readonly value: Env;
      /**
       * Put before the name when the API's address is `https://`, as `__Secure-` cookies are named.
       * Where the address is a variable the code asks it; curl cannot, and has the prefix always.
       */
      readonly securePrefix?: string;
      /** The cookie file that signing in with curl wrote, for curl to send in place of the value. */
      readonly jar?: string;
    };

export type RequestHeader = readonly [name: string, value: Text];

/** What every example of an operation says: the call, without the syntax of a language. */
export interface RequestData {
  readonly method: string;
  /** What follows the API's address: the path, and the query the example sends. */
  readonly path: Text;
  readonly headers: readonly RequestHeader[];
  /** The cookies the document asks for as parameters, each `name=value`. */
  readonly cookies: readonly string[];
  readonly auth: readonly RequestAuth[];
  /** The JSON body, or `undefined` for a request with none. */
  readonly body: unknown;
}

export interface RequestOptions {
  /**
   * The API's address: a variable of the environment, or the address itself. By default the
   * document's first server, or the variable `API_URL` when it names none.
   */
  readonly base?: Env | string;
  /** How a scheme is written, by its name in the document, in place of what the document says. */
  readonly auth?: Readonly<Record<string, RequestAuth>>;
  /** Headers of an operation that the document does not list. */
  readonly headers?: (operation: Operation) => readonly RequestHeader[];
}

/** One of the security schemes a call must satisfy. */
export interface RequestAccess {
  /** Its name in the document. */
  readonly scheme: string;
  /** How the examples satisfy it; `undefined` for one they cannot write, such as a digest. */
  readonly auth: RequestAuth | undefined;
  /** The name of its cookie; two, plain and secure, where that depends on an address not known. */
  readonly cookieNames?: readonly string[];
}

export interface Requests {
  readonly requestOf: (operation: Operation) => RequestData;
  /**
   * The example in each language that can make the call, curl first: none for a body that is not
   * JSON, and no JavaScript for a GET with a body, which `fetch` refuses to send.
   */
  readonly samplesOf: (operation: Operation) => readonly RequestSample[];
  /** What a call must send to be let in, scheme by scheme: nothing for a public operation. */
  readonly accessOf: (operation: Operation) => readonly RequestAccess[];
  /** The environment variables the examples read, in the order a request writes them. */
  readonly variablesOf: (operation: Operation) => readonly string[];
}

const JSON_TYPE = "application/json";
/** Headers OpenAPI says to describe elsewhere, so a parameter of the name is not one. */
const NOT_PARAMETERS = new Set(["accept", "content-type", "authorization"]);

/** Variables a shell has of its own, which a reader must not set to a key. */
const OF_THE_SHELL = new Set(["HOME", "LANG", "PATH", "PWD", "SHELL", "TERM", "USER"]);

/** `petstore_auth` as the name of a variable: `PETSTORE_AUTH`; `usual` for a name with no letters. */
const variableOf = (scheme: string, usual: string): string => {
  const name = scheme
    .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
    .replace(/\W+/g, "_")
    .replace(/^(?=\d)/, "_")
    .toUpperCase();
  if (!/[A-Z]/.test(name)) return usual;
  return OF_THE_SHELL.has(name) ? `API_${name}` : name;
};

/** Ways of HTTP that answer a challenge or sign the call, which one header cannot do. */
const NOT_ONE_HEADER = /^(?:digest|dpop|hoba|mutual|negotiate|oauth|scram-.*|vapid)$/i;

/** How a call satisfies a scheme, as the document describes it; `undefined` for one it cannot write. */
const authOf = (scheme: Schema, variable: (usual: string) => string): RequestAuth | undefined => {
  const name = textOf(scheme["name"]) ?? "";
  const kind = textOf(scheme["type"]);
  if (kind === "apiKey") {
    const value = { env: variable(scheme["in"] === "cookie" ? "API_COOKIE" : "API_KEY") };
    if (scheme["in"] === "cookie") return { in: "cookie", name, value };
    return { in: scheme["in"] === "query" ? "query" : "header", name, value: [value] };
  }
  if (kind === "http" && textOf(scheme["scheme"])?.toLowerCase() === "basic") {
    const prefix = variable("API");
    return {
      in: "basic",
      user: { env: `${prefix}_USER` },
      password: { env: `${prefix}_PASSWORD` },
    };
  }
  if (kind === "http" || kind === "oauth2" || kind === "openIdConnect") {
    if (kind === "http" && NOT_ONE_HEADER.test(textOf(scheme["scheme"]) ?? "")) return undefined;
    const word = kind === "http" ? (textOf(scheme["scheme"]) ?? "bearer") : "bearer";
    const label = word.charAt(0).toUpperCase() + word.slice(1);
    return {
      in: "header",
      name: "authorization",
      value: [`${label} `, { env: variable("API_TOKEN") }],
    };
  }
  return undefined;
};

const isHttps = (base: Env | string): boolean => typeof base === "string" && /^https:/i.test(base);

interface Cookie {
  readonly name: string;
  readonly value: Text;
  /** The variable the example keeps the name in, where the name depends on the address. */
  readonly variable: string | undefined;
  readonly prefix: string;
  readonly jar: string | undefined;
}

/** The cookies of a call, each with the name it has where the address alone decides it. */
const cookiesOf = (data: RequestData, base: Env | string): readonly Cookie[] => [
  ...data.auth
    .filter((auth) => auth.in === "cookie")
    .map((cookie, index) => {
      const prefix = cookie.securePrefix ?? "";
      const isOpen = prefix !== "" && typeof base !== "string";
      return {
        name: isHttps(base) ? `${prefix}${cookie.name}` : cookie.name,
        value: [cookie.value],
        variable: isOpen ? `cookie${index === 0 ? "" : index + 1}` : undefined,
        prefix,
        jar: cookie.jar,
      };
    }),
  ...data.cookies.map((pair) => {
    const at = pair.indexOf("=");
    const [name, value] = [pair.slice(0, at), [pair.slice(at + 1)]];
    return { name, value, variable: undefined, prefix: "", jar: undefined };
  }),
];

const headersOf = (data: RequestData): readonly RequestHeader[] => [
  ...data.auth.flatMap((auth) => (auth.in === "header" ? [[auth.name, auth.value] as const] : [])),
  ...data.headers,
];
const basicOf = (data: RequestData) => data.auth.find((auth) => auth.in === "basic");

const COOKIE_NOTE = (prefix: string) =>
  `On an https:// address the server names the cookie with the ${prefix} prefix.`;

type Generator = (data: RequestData, base: Env | string) => string;

const curl: Generator = (data, base) => {
  const text = (value: Text) => shellText(withBase(value, base));
  // `-X HEAD` would wait for a body that never comes; `-I` is how curl asks for the head.
  // Given a body, curl posts unless it is told not to.
  const isPlainGet = data.method === "GET" && data.body === undefined;
  const how = isPlainGet ? "" : data.method === "HEAD" ? "-I " : `-X ${data.method} `;
  const lines = [`curl ${how}${text([BASE, ...data.path])}`];
  const basic = basicOf(data);
  if (basic !== undefined) lines.push(`-u ${text([basic.user, ":", basic.password])}`);
  for (const cookie of cookiesOf(data, base)) {
    lines.push(
      cookie.jar === undefined
        ? `-b ${text([cookie.variable === undefined ? "" : cookie.prefix, `${cookie.name}=`, ...cookie.value])}`
        : `-b ${/^[\w./-]+$/.test(cookie.jar) ? cookie.jar : shellSingle(cookie.jar)}`,
    );
  }
  for (const [name, value] of headersOf(data)) lines.push(`-H ${text([`${name}: `, ...value])}`);
  if (data.body !== undefined) {
    lines.push(`-d ${shellSingle(JSON.stringify(data.body, null, 2))}`);
  }
  return lines.join(" \\\n  ");
};

const javascript: Generator = (data, base) => {
  const text = (value: Text) => jsText(withBase(value, base));
  const cookies = cookiesOf(data, base);
  const lines = [`const url = ${text([BASE, ...data.path])};`];
  for (const { variable, prefix, name } of cookies) {
    if (variable === undefined) continue;
    lines.push(
      `// ${COOKIE_NOTE(prefix)}`,
      `const ${variable} = (${text([BASE])}.startsWith("https://") ? ${jsString(prefix)} : "") + ${jsString(name)};`,
    );
  }
  const headers: string[] = [];
  if (cookies.length > 0) {
    const pairs = cookies.map(
      ({ variable, name, value }) =>
        `${variable === undefined ? jsInTemplate([`${name}=`]) : `\${${variable}}=`}${jsInTemplate(value)}`,
    );
    headers.push(`cookie: \`${pairs.join("; ")}\`,`);
  }
  const basic = basicOf(data);
  if (basic !== undefined) {
    headers.push(
      `authorization: \`Basic \${btoa(${jsText([basic.user, ":", basic.password])})}\`,`,
    );
  }
  for (const [name, value] of headersOf(data)) headers.push(`${jsKey(name)}: ${text(value)},`);
  const options = [`method: ${jsString(data.method)},`];
  if (headers.length > 0) options.push(`headers: {\n    ${headers.join("\n    ")}\n  },`);
  if (data.body !== undefined) {
    options.push(`body: JSON.stringify(${indentRest(jsValue(data.body), "  ")}),`);
  }
  lines.push(
    `const response = await fetch(url, {\n  ${options.join("\n  ")}\n});`,
    "console.log(response.status, await response.text());",
  );
  return lines.join("\n");
};

/** Whether an example reads the environment, and so needs the language's module for it. */
const usesEnv = (data: RequestData, base: Env | string): boolean =>
  typeof base !== "string" ||
  data.auth.some((auth) => auth.in === "basic" || auth.in === "cookie") ||
  readsEnv([...data.path, ...headersOf(data).flatMap(([, value]) => value)]);

const python: Generator = (data, base) => {
  const cookies = cookiesOf(data, base);
  const lines = [
    ...(usesEnv(data, base) ? ["import os", ""] : []),
    "import requests",
    "",
    `base = ${pythonText([base])}`,
    `url = ${pythonText([BASE, ...data.path])}`,
  ];
  for (const { variable, prefix, name } of cookies) {
    if (variable === undefined) continue;
    lines.push(
      `# ${COOKIE_NOTE(prefix)}`,
      `${variable} = (${pythonString(prefix)} if base.startswith("https://") else "") + ${pythonString(name)}`,
    );
  }
  const options = [pythonString(data.method), "url"];
  const basic = basicOf(data);
  if (basic !== undefined) {
    options.push(`auth=(${pythonText([basic.user])}, ${pythonText([basic.password])})`);
  }
  const pairs = cookies.map(
    ({ variable, name, value }) => [variable ?? pythonString(name), pythonText(value)] as const,
  );
  // A dictionary has a name once, so cookies that share one go into a header written here.
  const isRepeated = new Set(pairs.map(([name]) => name)).size < pairs.length;
  if (pairs.length > 0 && !isRepeated) {
    options.push(`cookies={${pairs.map((pair) => pair.join(": ")).join(", ")}}`);
  }
  // `json=` sends this content type with a body; a request without one has to name it.
  const headers = headersOf(data).filter(
    ([name, value]) =>
      data.body === undefined ||
      data.body === null ||
      name.toLowerCase() !== "content-type" ||
      value.length !== 1 ||
      value[0] !== JSON_TYPE,
  );
  const written = headers.map(([name, value]) => `${pythonString(name)}: ${pythonText(value)}`);
  if (isRepeated) {
    const list = pairs.map((pair) => `(${pair.join(", ")})`).join(", ");
    written.push(`"cookie": "; ".join(f"{name}={value}" for name, value in [${list}])`);
  }
  if (written.length > 0) options.push(`headers={${written.join(", ")}}`);
  // `json=None` is how requests is told that there is no body.
  if (data.body === null) options.push('data="null"');
  else if (data.body !== undefined)
    options.push(`json=${indentRest(pythonValue(data.body), "    ")}`);
  lines.push(
    `response = requests.request(\n    ${options.join(",\n    ")},\n)`,
    "print(response.status_code, response.text)",
  );
  return lines.join("\n");
};

/** A header's name as Go writes it: `content-type` as `Content-Type`. */
const goHeader = (name: string): string =>
  name
    .toLowerCase()
    .replace(
      /(^|-)([a-z])/g,
      (_, dash: string, letter: string) => `${dash}${letter.toUpperCase()}`,
    );

const go: Generator = (data, base) => {
  const cookies = cookiesOf(data, base);
  const statements = [`base := ${goText([base])}`, `url := ${goText([BASE, ...data.path], " + ")}`];
  if (data.body !== undefined) {
    statements.push(`body := strings.NewReader(${goString(JSON.stringify(data.body, null, 2))})`);
  }
  statements.push(
    `req, err := http.NewRequest(${goQuoted(data.method)}, url, ${data.body === undefined ? "nil" : "body"})`,
    "if err != nil {\n\t\tpanic(err)\n\t}",
  );
  const basic = basicOf(data);
  if (basic !== undefined) {
    statements.push(`req.SetBasicAuth(${goText([basic.user])}, ${goText([basic.password])})`);
  }
  for (const { variable, prefix, name, value } of cookies) {
    if (variable === undefined) {
      statements.push(`req.Header.Add("Cookie", ${goText([`${name}=`, ...value])})`);
      continue;
    }
    statements.push(
      `// ${COOKIE_NOTE(prefix)}`,
      `${variable} := ${goQuoted(name)}`,
      `if strings.HasPrefix(base, "https://") {\n\t\t${variable} = ${goQuoted(prefix)} + ${variable}\n\t}`,
      `req.Header.Add("Cookie", ${variable}+"="+${goText(value)})`,
    );
  }
  for (const [name, value] of headersOf(data)) {
    statements.push(`req.Header.Add(${goQuoted(goHeader(name))}, ${goText(value)})`);
  }
  statements.push(
    "res, err := http.DefaultClient.Do(req)",
    "if err != nil {\n\t\tpanic(err)\n\t}",
    "defer res.Body.Close()",
    "answer, _ := io.ReadAll(res.Body)",
    "fmt.Println(res.Status, string(answer))",
  );
  // Go refuses an import that nothing uses.
  const imports = [
    "fmt",
    "io",
    "net/http",
    ...(usesEnv(data, base) ? ["os"] : []),
    ...(data.body !== undefined || cookies.some(({ variable }) => variable !== undefined)
      ? ["strings"]
      : []),
  ];
  return [
    "package main",
    "",
    `import (\n${imports.map((name) => `\t"${name}"`).join("\n")}\n)`,
    "",
    `func main() {\n\t${statements.join("\n\t")}\n}`,
  ].join("\n");
};

const GENERATORS = [
  { language: "curl", label: "curl", highlight: "bash", write: curl },
  { language: "js", label: "JavaScript", highlight: "js", write: javascript },
  { language: "python", label: "Python", highlight: "python", write: python },
  { language: "go", label: "Go", highlight: "go", write: go },
] as const;

/**
 * Whether the example leaves out a body the call may do without: one whose example is `null`, or
 * that of a GET of which the document does not say what it would hold.
 */
const isNeedless = ({ method, body }: Operation): boolean =>
  body?.required === false &&
  (body.example === null ||
    (method === "GET" && body.type === "any" && JSON.stringify(body.example) === "{}"));

/** The example of a parameter, or `<its name>` for the reader to fill in. */
const shownOf = (examples: Readonly<Record<string, string>>, name: string): string =>
  (Object.hasOwn(examples, name) ? examples[name] : undefined) ?? `<${name}>`;

/** Whether an example sends a parameter: one it must have, or one there is an example of. */
const isSent = (examples: Readonly<Record<string, string>>) => (field: Field) =>
  field.required || Object.hasOwn(examples, field.name);

/** The example requests of a reference's operations. */
export const createRequests = (
  reference: OpenApiReference,
  options: RequestOptions = {},
): Requests => {
  const base = options.base ?? reference.serverUrl ?? { env: "API_URL" };
  const schemes = Object.entries(reference.securitySchemes);
  const names = new Set<string>();
  /** A variable no other scheme reads: a second one of the same name gets a number. */
  const own = (name: string): string => {
    let variable = name;
    for (let count = 2; names.has(variable); count += 1) variable = `${name}_${count}`;
    names.add(variable);
    return variable;
  };
  // One scheme reads the usual variable; more than one read a variable each, named after them.
  const written = new Map(
    schemes.flatMap(([name, scheme]) => {
      const auth =
        options.auth !== undefined && Object.hasOwn(options.auth, name)
          ? options.auth[name]
          : authOf(scheme, (usual) => own(schemes.length > 1 ? variableOf(name, usual) : usual));
      return auth === undefined ? [] : [[name, auth] as const];
    }),
  );

  const accessOf = ({ security }: Operation): readonly RequestAccess[] =>
    security.map((scheme) => {
      const auth = written.get(scheme);
      if (auth?.in !== "cookie") return { scheme, auth };
      const { name, securePrefix = "" } = auth;
      const secure = `${securePrefix}${name}`;
      const known = typeof base === "string" ? [isHttps(base) ? secure : name] : [name, secure];
      return { scheme, auth, cookieNames: [...new Set(known)] };
    });

  const requestOf = (operation: Operation): RequestData => {
    const auth = accessOf(operation).flatMap((access) => access.auth ?? []);
    const query: Text[number][] = [];
    const ask = (...pair: Text) => query.push(query.length === 0 ? "?" : "&", ...pair);
    for (const { name, required } of operation.queryParameters) {
      const given = Object.hasOwn(operation.exampleQuery, name)
        ? operation.exampleQuery[name]
        : undefined;
      // An empty list has nothing to send.
      if (given !== undefined && given !== "") ask(given);
      else if (required) ask(`${encoded(name)}=<${name}>`);
    }
    for (const way of auth) {
      if (way.in === "query") ask(`${encoded(way.name)}=`, ...way.value);
    }
    const path = operation.path.replace(/\{([^{}]+)\}/g, (_, name: string) =>
      shownOf(operation.examplePath, name),
    );
    const cookies = operation.cookieParameters
      .filter(isSent(operation.exampleCookies))
      .flatMap(({ name }) =>
        Object.hasOwn(operation.exampleCookies, name)
          ? shownOf(operation.exampleCookies, name).split("; ").filter(Boolean)
          : [`${encoded(name)}=<${name}>`],
      );
    const headers: RequestHeader[] = operation.headerParameters
      .filter(({ name }) => !NOT_PARAMETERS.has(name.toLowerCase()))
      .filter(isSent(operation.exampleHeaders))
      .map(({ name }) => [name, [shownOf(operation.exampleHeaders, name)]]);
    headers.push(...(options.headers?.(operation) ?? []));
    // A HEAD asks for the head of an answer, and carries no body.
    const sent = operation.method === "HEAD" || isNeedless(operation) ? undefined : operation.body;
    if (sent !== undefined && !headers.some(([name]) => name.toLowerCase() === "content-type")) {
      headers.push(["content-type", [sent.mediaType]]);
    }
    const { method } = operation;
    return { method, path: [path, ...query], headers, cookies, auth, body: sent?.example };
  };

  return {
    requestOf,
    samplesOf: (operation) => {
      // An example that left the body out would show a call the API refuses.
      if (operation.otherBody !== undefined) return [];
      const data = requestOf(operation);
      // `fetch` refuses to send a GET with a body, and a TRACE at all.
      const isFetched =
        data.method !== "TRACE" && !(data.method === "GET" && data.body !== undefined);
      return GENERATORS.filter(({ language }) => isFetched || language !== "js").map(
        ({ write, ...sample }) => ({ ...sample, code: write(data, base) }),
      );
    },
    accessOf,
    variablesOf: (operation) => {
      const { path, auth, headers } = requestOf(operation);
      const read = [
        [BASE],
        path,
        ...auth.map((way) =>
          way.in === "basic"
            ? [way.user, way.password]
            : way.in === "cookie"
              ? [way.value]
              : way.value,
        ),
        ...headers.map(([, value]) => value),
      ].flatMap((text) => withBase(text, base));
      return [
        ...new Set(
          read.flatMap((part) => (typeof part === "object" && "env" in part ? [part.env] : [])),
        ),
      ];
    },
  };
};
