import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Script } from "node:vm";
import * as fc from "fast-check";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  SECURE_PREFIX,
  SESSION_COOKIE,
  goQuoted,
  goString,
  jsUrl,
  pythonString,
  requestOf,
  requestSamples,
  shellSingle,
  shellUrl,
  type RequestLanguage,
} from "./requests";
import { OPERATIONS, type Operation } from "./spec";
import { needTool, testWithTool } from "./tools";

// The example requests run: each language's code is executed with an https:// and an http://
// address, the network replaced by a stand-in that records the request, and what it would have
// sent is checked. The literals each generator writes are read back by the language itself.

const work = mkdtempSync(join(tmpdir(), "davloom-requests-"));
afterAll(() => rmSync(work, { recursive: true, force: true }));

const sample = (op: Operation, language: RequestLanguage): string =>
  requestSamples(op).find((candidate) => candidate.language === language)?.code ?? "";

const run = (
  command: string,
  args: readonly string[],
  options: { input?: string; cwd?: string; env?: Record<string, string> } = {},
): string => {
  const result = spawnSync(command, args, {
    input: options.input,
    cwd: options.cwd,
    env: { ...process.env, ...options.env },
    encoding: "utf8",
  });
  if (result.error !== undefined) throw result.error;
  if (result.status !== 0) throw new Error(`${command} failed: ${result.stderr}${result.stdout}`);
  return result.stdout;
};

/** A line of JSON a stand-in printed. */
const parsed = (line: string): unknown => JSON.parse(line);

const SESSION = "token.signature";
const ADDRESSES = [
  ["https://davloom.example.workers.dev", `${SECURE_PREFIX}${SESSION_COOKIE}`],
  ["http://127.0.0.1:8787", SESSION_COOKIE],
] as const;

/** What a request sent: its method, address, cookie, origin, content type and body. */
interface Sent {
  method: string;
  url: string;
  cookie: string | null;
  origin: string | null;
  type: string | null;
  body: unknown;
}

/** What every language must have sent for an operation, at an address. */
const expected = (op: Operation, base: string, cookieName: string): Sent => {
  const data = requestOf(op);
  return {
    method: data.method,
    url: `${base}${data.path}`,
    cookie: data.session ? `${cookieName}=${SESSION}` : null,
    origin: data.write ? base : null,
    type: data.write ? "application/json" : null,
    body: data.body ?? null,
  };
};

/** Runs an operation's JavaScript with `fetch` replaced by one that records the request. */
const runJavaScript = async (op: Operation, base: string): Promise<Sent> => {
  let sent: Sent | undefined;
  const fetch = (
    url: string,
    init: { method: string; headers?: Record<string, string>; body?: string },
  ) => {
    sent = {
      method: init.method,
      url,
      cookie: init.headers?.["cookie"] ?? null,
      origin: init.headers?.["origin"] ?? null,
      type: init.headers?.["content-type"] ?? null,
      body: init.body === undefined ? null : JSON.parse(init.body),
    };
    return Promise.resolve({ status: 200, text: () => Promise.resolve("") });
  };
  const program = new Script(`(async () => {\n${sample(op, "js")}\n})()`);
  await program.runInNewContext({
    fetch,
    JSON,
    console: { log: () => undefined },
    process: { env: { DAVLOOM_URL: base, DAVLOOM_SESSION: SESSION } },
  });
  if (sent === undefined) throw new Error(`${op.id} sent nothing`);
  return sent;
};

describe("the JavaScript example, run", () => {
  it.each(OPERATIONS.map((op) => [op.id, op] as const))(
    "of %s sends the cookie named for each address",
    async (_id, op) => {
      for (const [base, name] of ADDRESSES) {
        expect(await runJavaScript(op, base), base).toEqual(expected(op, base, name));
      }
    },
  );
});

const withPython = testWithTool("python3");
const withShell = testWithTool("sh");
const GO = needTool("go");
const withGo = testWithTool("go", GO);

describe("the Python example, run", () => {
  withPython("of every operation sends the cookie named for each address", () => {
    // A stand-in for `requests` that prints what it was asked to send, one JSON line a call.
    const stub = join(work, "python");
    mkdirSync(stub, { recursive: true });
    writeFileSync(
      join(stub, "requests.py"),
      [
        "import json",
        "class Response:",
        "    status_code = 200",
        "    text = ''",
        "def request(method, url, cookies=None, headers=None, json=None):",
        "    import json as j",
        "    cookie = '; '.join(f'{k}={v}' for k, v in (cookies or {}).items()) or None",
        // As requests itself does, `json=` names the content type.
        "    sent = {**({'content-type': 'application/json'} if json is not None else {}), **(headers or {})}",
        "    print(j.dumps({'method': method, 'url': url, 'cookie': cookie,",
        "        'origin': sent.get('origin'), 'type': sent.get('content-type'), 'body': json}))",
        "    return Response()",
        "",
      ].join("\n"),
    );
    for (const [base, name] of ADDRESSES) {
      const program = OPERATIONS.map(
        (op) =>
          `exec(compile(${JSON.stringify(sample(op, "python"))}, ${JSON.stringify(op.id)}, "exec"), {})`,
      ).join("\n");
      const lines = run(
        "python3",
        ["-c", `import sys\nsys.path.insert(0, ${JSON.stringify(stub)})\n${program}`],
        {
          env: { DAVLOOM_URL: base, DAVLOOM_SESSION: SESSION },
        },
      )
        .trim()
        .split("\n")
        // The example's own `print` of the answer follows each request.
        .filter((line) => line.startsWith("{"));
      expect(lines.map((line) => parsed(line))).toEqual(
        OPERATIONS.map((op) => expected(op, base, name)),
      );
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
		"cookie": header("Cookie"), "origin": header("Origin"),
		"type": header("Content-Type"), "body": body})
	fmt.Fprintln(os.Stderr, string(line))
	return &http.Response{StatusCode: 200, Status: "200 OK", Body: io.NopCloser(strings.NewReader("")), Request: req}, nil
}
`;

// Strings with what each language treats specially: quotes, `$`, backquotes, backslashes, `${`,
// `!`, line ends, control characters, non-ASCII text and lone surrogates.
const tricky = fc.string({
  unit: fc.oneof(
    fc.constantFrom(
      "'",
      '"',
      "$",
      "`",
      "\\",
      "${",
      "!",
      "\n",
      "\r",
      "\t",
      "\u0000",
      "\u007f",
      "é",
      "名",
      "😀",
      "\ud800",
      "\udc00",
      " ",
    ),
    fc.string({ unit: "binary", minLength: 1, maxLength: 1 }),
  ),
  maxLength: 12,
});
const samples = fc.sample(tricky, 300);
/** What UTF-8 sends for a text: a lone surrogate as U+FFFD. */
const utf8Hex = (text: string): string => Buffer.from(text, "utf8").toString("hex");

describe("the literals of the generators", () => {
  withShell("in the shell, an address and a single-quoted word read back as written", () => {
    // A shell word cannot hold NUL; everything else, a lone surrogate included, goes as UTF-8.
    const words = samples.filter((text) => !text.includes("\u0000"));
    const script = words
      .map(
        (text) =>
          `printf '%s' ${shellUrl(text)} | od -An -v -tx1 | tr -d ' \\n'; echo; printf '%s' ${shellSingle(text)} | od -An -v -tx1 | tr -d ' \\n'; echo`,
      )
      .join("\n");
    const lines = run("sh", ["-c", script], { env: { DAVLOOM_URL: "https://x" } }).split("\n");
    words.forEach((text, index) => {
      expect(lines[index * 2], JSON.stringify(text)).toBe(utf8Hex(`https://x${text}`));
      expect(lines[index * 2 + 1], JSON.stringify(text)).toBe(utf8Hex(text));
    });
  });

  it("in JavaScript, an address reads back as written", () => {
    fc.assert(
      fc.property(tricky, (text) => {
        const value: unknown = new Script(jsUrl(text)).runInNewContext({
          process: { env: { DAVLOOM_URL: "https://x" } },
        });
        expect(value).toBe(`https://x${text}`);
      }),
    );
  });

  withPython("in Python, a string reads back as written", () => {
    const program = samples.map((text) => `print(json.dumps(${pythonString(text)}))`).join("\n");
    const lines = run("python3", ["-c", `import json\n${program}`])
      .trim()
      .split("\n");
    expect(lines.map((line) => parsed(line))).toEqual(samples);
  });
});

const GO_EXAMPLES = ["deleteKeysId", "postKeys", "getHealth", "getAudit"] as const;

/** An operation's Go example, sending through `echo` in the place of the network. */
const goExample = (op: Operation): string =>
  `${sample(op, "go")
    .replace("http.DefaultClient.Do(req)", "(&http.Client{Transport: echo{}}).Do(req)")
    .replace("import (\n", 'import (\n\t"encoding/json"\n')
    .replace(/\t"strings"\n/, "")
    .replace("import (\n", 'import (\n\t"strings"\n')}\n${GO_ECHO}`;

/** A program that prints, in hex, the bytes of each sample as both Go literals write it. */
const goLiterals = (): string => {
  const lines = samples.flatMap((text) => [
    `\tfmt.Println(hex.EncodeToString([]byte(${goQuoted(text)})))`,
    `\tfmt.Println(hex.EncodeToString([]byte(${goString(text)})))`,
  ]);
  return `package main\n\nimport (\n\t"encoding/hex"\n\t"fmt"\n)\n\nfunc main() {\n${lines.join("\n")}\n}\n`;
};

describe("in Go", () => {
  const programs = join(work, "go");
  const binaries = join(programs, "bin");

  // Every Go program is one package of one module, built by one `go build`: the standard library
  // compiles once, which on a cold cache takes longer than a test may.
  beforeAll(() => {
    if (GO.action !== "run") return;
    for (const op of OPERATIONS.filter((candidate) =>
      GO_EXAMPLES.some((id) => id === candidate.id),
    )) {
      mkdirSync(join(programs, op.id), { recursive: true });
      writeFileSync(join(programs, op.id, "main.go"), goExample(op));
    }
    mkdirSync(join(programs, "literals"), { recursive: true });
    writeFileSync(join(programs, "literals", "main.go"), goLiterals());
    writeFileSync(join(programs, "go.mod"), "module examples\n\ngo 1.21\n");
    mkdirSync(binaries, { recursive: true });
    run("go", ["build", "-o", `${binaries}/`, "./..."], { cwd: programs });
  }, 300_000);

  for (const id of GO_EXAMPLES) {
    withGo(`the example of ${id} sends the cookie named for each address`, () => {
      const op = OPERATIONS.find((candidate) => candidate.id === id);
      if (op === undefined) throw new Error(id);
      for (const [base, name] of ADDRESSES) {
        const result = spawnSync(join(binaries, id), [], {
          env: { ...process.env, DAVLOOM_URL: base, DAVLOOM_SESSION: SESSION },
          encoding: "utf8",
        });
        expect(result.status, result.stderr).toBe(0);
        const sent = parsed(result.stderr.trim());
        // Go writes the address it sends percent-encoded; it is the same address.
        if (typeof sent !== "object" || sent === null || !("url" in sent))
          throw new Error(result.stderr);
        expect({ ...sent, url: decodeURI(String(sent.url)) }, base).toEqual(
          expected(op, base, name),
        );
      }
    });
  }

  withGo("a quoted string and a body read back as UTF-8 sends them", () => {
    // An empty text prints an empty line, so only the last line end goes.
    const out = run(join(binaries, "literals"), []).replace(/\n$/, "").split("\n");
    samples.forEach((text, index) => {
      expect(out[index * 2], JSON.stringify(text)).toBe(utf8Hex(text));
      expect(out[index * 2 + 1], JSON.stringify(text)).toBe(utf8Hex(text));
    });
  });
});
