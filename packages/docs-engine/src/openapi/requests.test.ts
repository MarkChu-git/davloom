import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Script } from "node:vm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PETSTORE } from "./petstore.testing";
import { readOpenApi, type Operation } from "./reference";
import {
  createRequests,
  type RequestLanguage,
  type RequestOptions,
  type Requests,
} from "./requests";
import { needTool, testWithTool } from "./tools.testing";

// The example requests of a document with every way of being allowed in, run: each language's code
// is executed with the network replaced by a stand-in that records the request, for the address
// the document names and for one read from the environment.

const reference = readOpenApi(PETSTORE);
const operation = (id: string, from = reference): Operation => {
  const found = from.operations.find((candidate) => candidate.id === id);
  if (found === undefined) throw new Error(`No operation ${id}`);
  return found;
};
const codeOf = (requests: Requests, op: Operation, language: RequestLanguage): string =>
  requests.samplesOf(op).find((sample) => sample.language === language)?.code ?? "";

/** What a request sent. */
interface Sent {
  readonly method: string;
  readonly url: string;
  readonly cookie: string | null;
  readonly key: string | null;
  readonly auth: string | null;
  readonly trace: string | null;
  readonly type: string | null;
  readonly body: unknown;
}

const ENV = {
  API: "https://pets.test",
  LOCAL: "http://127.0.0.1:1",
  TOKEN: "t0ken",
  BASIC_USER: "ann",
  BASIC_PASSWORD: "p:ss",
  KEY_IN_HEADER: "header key",
  KEY_IN_QUERY: "query-key",
  COOKIE: "c00kie",
};
const PREFIXED = {
  cookie: {
    in: "cookie",
    name: "sid",
    value: { env: "COOKIE" },
    securePrefix: "__Secure-",
  },
} as const;
const EUROPE = "https://eu.pets.example/v1";

const HOSTS: readonly (readonly [string, RequestOptions, string, string])[] = [
  ["the document's address", {}, EUROPE, "sid"],
  ["an https address with a prefixed cookie", { auth: PREFIXED }, EUROPE, "__Secure-sid"],
  [
    "an https address of the environment",
    { base: { env: "API" }, auth: PREFIXED },
    ENV.API,
    "__Secure-sid",
  ],
  [
    "an http address of the environment",
    { base: { env: "LOCAL" }, auth: PREFIXED },
    ENV.LOCAL,
    "sid",
  ],
];

const nothing = { cookie: null, key: null, auth: null, trace: null, type: null, body: null };
/** What each operation must send, at an address. */
const expected = (base: string, cookie: string): Readonly<Record<string, Sent>> => ({
  listOrders: {
    ...nothing,
    method: "GET",
    url: `${base}/orders?status=%3Cstatus%3E&page%20size=20&api_key=query-key`,
  },
  placeOrder: {
    ...nothing,
    method: "POST",
    url: `${base}/orders`,
    cookie: `${cookie}=c00kie`,
    key: "header key",
    type: "application/vnd.pets+json",
    body: { pet: 7, note: "it's `fast` & $cheap" },
  },
  getPet: {
    ...nothing,
    method: "GET",
    url: `${base}/pets/7`,
    auth: "Bearer t0ken",
    trace: "<X-Trace>",
  },
  savePet: {
    ...nothing,
    method: "PUT",
    url: `${base}/pets/%3CpetId%3E`,
    auth: "Bearer t0ken",
    trace: "<X-Trace>",
    type: "application/json",
    body: { name: "Rex", born: "2026-11-16", pin: "string", kind: "cat", weight: 0 },
  },
  hasPet: {
    ...nothing,
    method: "HEAD",
    url: `${base}/pets/7`,
    auth: `Basic ${btoa("ann:p:ss")}`,
    trace: "<X-Trace>",
  },
  health: { ...nothing, method: "GET", url: `${base}/health` },
});
const IDS = Object.keys(expected("", ""));

/** The request with its address as it goes out: percent-encoded. */
const settled = (sent: Sent): Sent => ({ ...sent, url: new URL(sent.url).href });
/** The recorded request a stand-in printed as a line of JSON. */
// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- a line the stand-ins below print
const parsed = (line: string): Sent => JSON.parse(line) as Sent;

const run = (
  command: string,
  args: readonly string[],
  options: { cwd?: string; env?: Record<string, string> } = {},
): string => {
  const result = spawnSync(command, args, {
    cwd: options.cwd,
    env: { ...process.env, ...options.env },
    encoding: "utf8",
  });
  if (result.error !== undefined) throw result.error;
  if (result.status !== 0) throw new Error(`${command} failed: ${result.stderr}${result.stdout}`);
  return result.stdout;
};

const work = mkdtempSync(join(tmpdir(), "docs-engine-requests-"));
afterAll(() => rmSync(work, { recursive: true, force: true }));
const withShell = testWithTool("sh");
const withPython = testWithTool("python3");
const GO = needTool("go");
const withGo = testWithTool("go", GO);
const withGofmt = testWithTool("gofmt");

describe.each(HOSTS)("the examples at %s", (_name, options, base, cookie) => {
  const requests = createRequests(reference, options);
  const wanted = Object.entries(expected(base, cookie));

  it.each(wanted)("in JavaScript: %s", async (id, sent) => {
    let made: Sent | undefined;
    const fetch = (
      url: string,
      init: { method: string; headers?: Record<string, string>; body?: string },
    ) => {
      const headers = new Headers(init.headers);
      made = {
        method: init.method,
        url,
        cookie: headers.get("cookie"),
        key: headers.get("x-api-key"),
        auth: headers.get("authorization"),
        trace: headers.get("x-trace"),
        type: headers.get("content-type"),
        body: init.body === undefined ? null : JSON.parse(init.body),
      };
      return Promise.resolve({ status: 200, text: () => Promise.resolve("") });
    };
    const code = codeOf(requests, operation(id), "js");
    await new Script(`(async () => {\n${code}\n})()`).runInNewContext({
      fetch,
      btoa,
      JSON,
      console: { log: () => undefined },
      process: { env: ENV },
    });
    if (made === undefined) throw new Error(`${id} sent nothing`);
    expect(settled(made)).toEqual(sent);
  });

  withShell("in the shell, each argument curl is given", () => {
    // A curl that prints its arguments, each on a line of its own as JSON would hold it.
    const stub = join(work, "curl.ts");
    writeFileSync(stub, "console.log(JSON.stringify(process.argv.slice(2)));\n");
    const bin = join(work, "bin");
    mkdirSync(bin, { recursive: true });
    writeFileSync(join(bin, "curl"), `#!/bin/sh\nexec "${process.execPath}" "${stub}" "$@"\n`, {
      mode: 0o755,
    });
    for (const [id, sent] of wanted) {
      const out = run("sh", ["-c", codeOf(requests, operation(id), "curl")], {
        env: { ...ENV, PATH: `${bin}:${process.env["PATH"] ?? ""}` },
      });
      const words: unknown = JSON.parse(out);
      if (!Array.isArray(words)) throw new Error(out);
      const args = words.map(String);
      const after = (flag: string) =>
        args.flatMap((arg, at) => (arg === flag ? [args[at + 1]] : []));
      const headers = new Headers(
        after("-H").map((line = ""): [string, string] => [
          line.slice(0, line.indexOf(":")),
          line.slice(line.indexOf(":") + 1),
        ]),
      );
      const [user] = after("-u");
      const [body] = after("-d");
      expect(
        settled({
          method: args.includes("-I") ? "HEAD" : (after("-X")[0] ?? "GET"),
          url: args.find((arg) => /^https?:/.test(arg)) ?? "",
          cookie: after("-b")[0] ?? null,
          key: headers.get("x-api-key"),
          auth: user === undefined ? headers.get("authorization") : `Basic ${btoa(user)}`,
          trace: headers.get("x-trace"),
          type: headers.get("content-type"),
          body: body === undefined ? null : JSON.parse(body),
        }),
        id,
        // Where the address is a variable, curl's line cannot ask it for the scheme: the cookie
        // has its prefix, as it has at an https address.
      ).toEqual(
        base === ENV.LOCAL && sent.cookie !== null
          ? { ...sent, cookie: `__Secure-${sent.cookie}` }
          : sent,
      );
    }
  });

  withPython("in Python", () => {
    const stub = join(work, "python");
    mkdirSync(stub, { recursive: true });
    writeFileSync(
      join(stub, "requests.py"),
      `import base64
import json as j
class Response:
    status_code = 200
    text = ''
def request(method, url, auth=None, cookies=None, headers=None, json=None):
    sent = {**({'content-type': 'application/json'} if json is not None else {}),
            **{k.lower(): v for k, v in (headers or {}).items()}}
    if auth: sent['authorization'] = 'Basic ' + base64.b64encode(':'.join(auth).encode()).decode()
    print(j.dumps({'method': method, 'url': url,
        'cookie': '; '.join(f'{k}={v}' for k, v in (cookies or {}).items()) or None,
        'key': sent.get('x-api-key'), 'auth': sent.get('authorization'),
        'trace': sent.get('x-trace'), 'type': sent.get('content-type'), 'body': json}))
    return Response()
`,
    );
    const programs = IDS.map(
      (id) =>
        `exec(compile(${JSON.stringify(codeOf(requests, operation(id), "python"))}, ${JSON.stringify(id)}, "exec"), {})`,
    );
    const out = run(
      "python3",
      ["-c", ["import sys", `sys.path.insert(0, ${JSON.stringify(stub)})`, ...programs].join("\n")],
      { env: ENV },
    );
    const lines = out.split("\n").filter((line) => line.startsWith("{"));
    expect(lines.map((line) => settled(parsed(line)))).toEqual(wanted.map(([, sent]) => sent));
  });

  withGofmt("in Go, is code gofmt leaves as it is", () => {
    for (const id of IDS) {
      const code = `${codeOf(requests, operation(id), "go")}\n`;
      const result = spawnSync("gofmt", [], { input: code, encoding: "utf8" });
      expect([result.stderr, result.stdout], id).toEqual(["", code]);
    }
  });
});

/** A Go RoundTripper that prints the request it is given, put in the place of the network. */
const GO_ECHO = `
type echo struct{}

func (echo) RoundTrip(req *http.Request) (*http.Response, error) {
	var body any
	if req.Body != nil {
		raw, _ := io.ReadAll(req.Body)
		_ = json.Unmarshal(raw, &body)
	}
	header := func(name string) any {
		if value := req.Header.Get(name); value != "" {
			return value
		}
		return nil
	}
	line, _ := json.Marshal(map[string]any{"method": req.Method, "url": req.URL.String(),
		"cookie": header("Cookie"), "key": header("X-Api-Key"),
		"auth": header("Authorization"), "trace": header("X-Trace"),
		"type": header("Content-Type"), "body": body})
	fmt.Fprintln(os.Stderr, string(line))
	return &http.Response{StatusCode: 200, Status: "200 OK", Body: io.NopCloser(strings.NewReader("")), Request: req}, nil
}
`;

const nameOf = (host: number, id: string) => `${id.toLowerCase()}${host}`;

describe("the examples in Go", () => {
  const programs = join(work, "go");
  const binaries = join(programs, "bin");
  // Every program is one package of one module, built by one `go build`: the standard library
  // compiles once, which on a cold cache takes longer than a test may.
  beforeAll(() => {
    if (GO.action !== "run") return;
    HOSTS.forEach(([, options], host) => {
      const requests = createRequests(reference, options);
      for (const id of IDS) {
        const directory = join(programs, nameOf(host, id));
        mkdirSync(directory, { recursive: true });
        const code = codeOf(requests, operation(id), "go")
          .replace("http.DefaultClient.Do(req)", "(&http.Client{Transport: echo{}}).Do(req)")
          .replace(/\t"(?:strings|os)"\n/g, "")
          .replace("import (\n", 'import (\n\t"encoding/json"\n\t"os"\n\t"strings"\n');
        writeFileSync(join(directory, "main.go"), `${code}\n${GO_ECHO}`);
      }
    });
    writeFileSync(join(programs, "go.mod"), "module examples\n\ngo 1.21\n");
    mkdirSync(binaries, { recursive: true });
    run("go", ["build", "-o", `${binaries}/`, "./..."], { cwd: programs });
  }, 300_000);

  HOSTS.forEach(([name, , base, cookie], host) => {
    withGo(`send the request at ${name}`, () => {
      for (const [id, sent] of Object.entries(expected(base, cookie))) {
        const result = spawnSync(join(binaries, nameOf(host, id)), [], {
          env: { ...process.env, ...ENV },
          encoding: "utf8",
        });
        expect(result.status, result.stderr).toBe(0);
        expect(settled(parsed(result.stderr.trim())), id).toEqual(sent);
      }
    });
  });
});

const only = (document: object, options?: RequestOptions) => {
  const read = readOpenApi({ paths: { "/x": { get: { operationId: "x" } } }, ...document });
  return codeOf(createRequests(read, options), operation("x", read), "curl");
};

const secured = (scheme: object, name = "main") => ({
  security: [{ [name]: [] }],
  components: { securitySchemes: { [name]: scheme } },
});

const way = (name: string) =>
  ({ in: "cookie", name, value: { env: name }, securePrefix: "__Host-" }) as const;

const key = (name: string) => ({ type: "apiKey", in: "header", name });

const jsonParameter = (schema: object, example: string) => ({
  name: "filter",
  in: "query",
  content: { "application/json": { schema, example } },
});

const jsonQuery = (schema: object, example: string) => {
  const parameters = [jsonParameter(schema, example)];
  const read = readOpenApi({ paths: { "/x": { get: { operationId: "x", parameters } } } });
  return decodeURIComponent(operation("x", read).exampleQuery["filter"] ?? "");
};

const withBody = (method: string, schema: object, required: boolean) => {
  const read = readOpenApi({
    servers: [{ url: "https://a.example" }],
    paths: {
      "/x": {
        [method]: {
          operationId: "x",
          requestBody: { required, content: { "application/json": { schema } } },
        },
      },
    },
  });
  return createRequests(read).samplesOf(operation("x", read));
};

const codes = (method: string, schema: object, required = true) =>
  Object.fromEntries(
    withBody(method, schema, required).map(({ language, code }) => [language, code]),
  );

const sendsBody = (requestBody: object) => {
  const read = readOpenApi({
    servers: [{ url: "https://a.example" }],
    paths: { "/x": { get: { operationId: "x", requestBody } } },
  });
  return codeOf(createRequests(read), operation("x", read), "curl").includes("-d ");
};

describe("the call of an operation", () => {
  it("reads the address from API_URL when the document names none", () => {
    expect(only({})).toBe('curl "$API_URL/x"');
    expect(only({ servers: [{ url: "/v1" }] })).toBe('curl "$API_URL/x"');
    expect(only({}, { base: "https://a.example" })).toBe("curl 'https://a.example/x'");
  });

  it.each([
    [{ type: "http", scheme: "bearer" }, '-H "authorization: Bearer $API_TOKEN"'],
    [{ type: "http", scheme: "token" }, '-H "authorization: Token $API_TOKEN"'],
    [{ type: "http" }, '-H "authorization: Bearer $API_TOKEN"'],
    [{ type: "oauth2", flows: {} }, '-H "authorization: Bearer $API_TOKEN"'],
    [{ type: "openIdConnect" }, '-H "authorization: Bearer $API_TOKEN"'],
    [{ type: "http", scheme: "basic" }, '-u "$API_USER:$API_PASSWORD"'],
    [{ type: "apiKey", in: "header", name: "X-Key" }, '-H "X-Key: $API_KEY"'],
    [{ type: "apiKey", in: "cookie", name: "sid" }, '-b "sid=$API_COOKIE"'],
  ])("satisfies %j with %s", (scheme, line) => {
    expect(only(secured(scheme))).toBe(`curl "$API_URL/x" \\\n  ${line}`);
  });

  it("puts a key of the query in the address, and leaves out a scheme it cannot write", () => {
    expect(only(secured({ type: "apiKey", in: "query", name: "a key" }))).toBe(
      'curl "$API_URL/x?a%20key=$API_KEY"',
    );
    expect(only(secured({ type: "mutualTLS" }))).toBe('curl "$API_URL/x"');
    expect(only(secured({ type: "http", scheme: "Digest" }))).toBe('curl "$API_URL/x"');
  });

  it.each([
    ["petstore_auth", "PETSTORE_AUTH"],
    ["userToken", "USER_TOKEN"],
    ["2fa key", "_2FA_KEY"],
    // Setting PATH to a key would leave the reader's shell without its commands.
    ["path", "API_PATH"],
    ["认证", "API_TOKEN"],
    ["_", "API_TOKEN"],
  ])("names the variable of the scheme %j among several %s", (name, variable) => {
    const { security, components } = secured({ type: "http", scheme: "bearer" }, name);
    const securitySchemes = { ...components.securitySchemes, other: { type: "mutualTLS" } };
    expect(only({ security, components: { securitySchemes } })).toContain(`Bearer $${variable}"`);
  });

  it("takes the host's way to be allowed in, and its cookie file, over the document's", () => {
    const cookie = { in: "cookie", name: "sid", value: { env: "SID" } } as const;
    const scheme = secured({ type: "http", scheme: "bearer" });
    expect(only(scheme, { auth: { main: { ...cookie, jar: "jar.txt" } } })).toBe(
      'curl "$API_URL/x" \\\n  -b jar.txt',
    );
    expect(only(scheme, { auth: { main: { ...cookie, jar: "my jar" } } })).toContain("-b 'my jar'");
  });

  it("sends the headers the host adds, and the body's type once", () => {
    const requests = createRequests(reference, {
      headers: ({ method }) => (method === "PUT" ? [["Content-Type", ["text/json"]]] : []),
    });
    const code = codeOf(requests, operation("savePet"), "curl");
    expect(code.match(/content-type/gi)).toHaveLength(1);
    expect(code).toContain("-H 'Content-Type: text/json'");
  });

  it("shows no example of a request whose body is not JSON", () => {
    expect(createRequests(reference).samplesOf(operation("addPhoto"))).toEqual([]);
  });

  it("gives each scheme a variable of its own", () => {
    const code = only({
      security: [{ "api-key": [], api_key: [], 密钥: [], 口令: [] }],
      components: {
        securitySchemes: { "api-key": key("A"), api_key: key("B"), 密钥: key("C"), 口令: key("D") },
      },
    });
    expect(code.match(/\$API_KEY\w*/g)).toEqual([
      "$API_KEY",
      "$API_KEY_2",
      "$API_KEY_3",
      "$API_KEY_4",
    ]);
  });

  describe("with a body", () => {
    it("says GET to curl, which would post, and has no JavaScript, whose fetch refuses it", () => {
      const made = codes("get", { example: { q: 1 } });
      expect(Object.keys(made)).toEqual(["curl", "python", "go"]);
      expect(made["curl"]).toMatch(/^curl -X GET 'https:\/\/a\.example\/x' [\s\S]*-d '/);
    });

    it("leaves out of a GET a body it may do without and that nothing is said of", () => {
      const content = { "application/json": {} };
      expect(sendsBody({ content })).toBe(false);
      expect(sendsBody({ content, required: true })).toBe(true);
      expect(sendsBody({ content: { "application/json": { example: { q: 1 } } } })).toBe(true);
    });

    it("sends none with a HEAD, and has no JavaScript for a TRACE", () => {
      const head = codes("head", { example: { q: 1 } });
      expect(head["curl"]).toBe("curl -I 'https://a.example/x'");
      expect(Object.values(head).join("")).not.toMatch(/content-type|"q"/i);
      expect(Object.keys(head)).toContain("js");
      expect(Object.keys(codes("trace", {}))).not.toContain("js");
    });

    it("keeps a field called __proto__ in JavaScript, and a header of a name objects have", () => {
      const example: unknown = JSON.parse('{"__proto__": {"a": "\\"__proto__\\":"}, "b": 1}');
      expect(codes("post", { example })["js"]).toContain(
        '["__proto__"]: {\n      "a": "\\"__proto__\\":"\n    }',
      );
      const parameters = ["__proto__", "constructor"].flatMap((name) =>
        ["header", "cookie"].map((place) => ({ name, in: place, required: true })),
      );
      const read = readOpenApi({
        servers: [{ url: "https://a.example" }],
        paths: { "/{constructor}": { get: { operationId: "x", parameters } } },
      });
      const op = operation("x", read);
      expect(codeOf(createRequests(read), op, "curl")).toBe(
        [
          "curl 'https://a.example/<constructor>'",
          "-b '__proto__=<__proto__>'",
          "-b 'constructor=<constructor>'",
          "-H '__proto__: <__proto__>'",
          "-H 'constructor: <constructor>'",
        ].join(" \\\n  "),
      );
      expect(codeOf(createRequests(read), op, "js")).toContain('["__proto__"]: "<__proto__>",');
    });

    it("sends a body of null in Python too, which json= would leave out", () => {
      const made = codes("post", { type: "null" });
      expect(made["python"]).toContain('headers={"content-type": "application/json"}');
      expect(made["python"]).toContain('data="null"');
      expect(made["curl"]).toContain("-d 'null'");
      // Where the call may do without a body, that is what an example of null says.
      expect(codes("post", { type: "null" }, false)["curl"]).toBe(
        "curl -X POST 'https://a.example/x'",
      );
    });
  });

  it("sends the parameters as the document styles them, a cookie among them", () => {
    const read = readOpenApi({
      servers: [{ url: "https://a.example" }],
      paths: {
        "/x/{ids}": {
          get: {
            operationId: "x",
            parameters: [
              { name: "ids", in: "path", example: [1, 2] },
              { name: "status", in: "query", example: ["a", "b"] },
              { name: "none", in: "query", required: true, example: [] },
              { name: "bad", in: "query", example: "\ud800" },
              { name: "tenant", in: "cookie", required: true },
              { name: "theme", in: "cookie", example: "d$rk" },
              { name: "left", in: "cookie" },
              { name: "list", in: "cookie", example: [] },
            ],
          },
        },
      },
    });
    const made = createRequests(read);
    const op = operation("x", read);
    const url = "https://a.example/x/1,2?status=a&status=b&none=<none>&bad=%EF%BF%BD";
    expect(codeOf(made, op, "curl")).toBe(
      `curl '${url}' \\\n  -b 'tenant=<tenant>' \\\n  -b 'theme=d%24rk'`,
    );
    expect(codeOf(made, op, "js")).toContain("cookie: `tenant=<tenant>; theme=d%24rk`,");
    expect(codeOf(made, op, "python")).toContain(
      'cookies={"tenant": "<tenant>", "theme": "d%24rk"}',
    );
    expect(codeOf(made, op, "python")).not.toContain("import os");
    expect(codeOf(made, op, "go")).toContain('req.Header.Add("Cookie", "theme=d%24rk")');
  });

  it("sends a list of a cookie whole, whose name a dictionary of Python would hold once", () => {
    const parameters = [{ name: "n", in: "cookie", example: [1, 2] }];
    const read = readOpenApi({ paths: { "/x": { get: { operationId: "x", parameters } } } });
    const made = createRequests(read, { base: "https://a.example" });
    const python = codeOf(made, operation("x", read), "python");
    expect(python).toContain(
      'headers={"cookie": "; ".join(f"{name}={value}" for name, value in [("n", "1"), ("n", "2")])}',
    );
    expect(python).not.toContain("cookies=");
    expect(codeOf(made, operation("x", read), "js")).toContain("cookie: `n=1; n=2`,");
  });

  it("reads the JSON of a parameter that is given as its text", () => {
    expect(jsonQuery({ type: "object" }, '{ "a": 1 }')).toBe('filter={"a":1}');
    expect(jsonQuery({ type: "integer" }, "5")).toBe("filter=5");
    expect(jsonQuery({ type: "boolean" }, "true")).toBe("filter=true");
    expect(jsonQuery({ type: "string" }, "5")).toBe('filter="5"');
    expect(jsonQuery({ type: "string" }, '"abc"')).toBe('filter="abc"');
    expect(jsonQuery({ type: "string" }, ' "abc"\n')).toBe('filter="abc"');
    expect(jsonQuery({ type: "integer" }, "1234567890123456789")).toBe(
      "filter=1234567890123456789",
    );
    expect(jsonQuery({ type: "integer", nullable: true }, "null")).toBe("filter=null");
    expect(jsonQuery({ type: "object" }, "{ a")).toBe('filter="{ a"');
    expect(jsonQuery({ type: "string" }, '{ "a": 1 }')).toBe(String.raw`filter="{ \"a\": 1 }"`);
  });

  it("names two cookies apart", () => {
    const two = readOpenApi({
      security: [{ a: [], b: [] }],
      paths: { "/x": { get: { operationId: "x" } } },
      components: {
        securitySchemes: {
          a: { type: "apiKey", in: "cookie", name: "one" },
          b: { type: "apiKey", in: "cookie", name: "two" },
        },
      },
    });
    const plain = createRequests(two);
    expect(codeOf(plain, operation("x", two), "js")).toContain(
      "cookie: `one=${process.env.A}; two=${process.env.B}`,",
    );
    const prefixed = createRequests(two, { auth: { a: way("one"), b: way("two") } });
    expect(codeOf(prefixed, operation("x", two), "js")).toContain(
      "cookie: `${cookie}=${process.env.one}; ${cookie2}=${process.env.two}`,",
    );
  });
});
