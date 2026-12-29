import { spawnSync } from "node:child_process";
import { Script } from "node:vm";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import openApi from "./openapi.json";
import {
  SESSION_COOKIE,
  curlOf,
  goString,
  jsUrl,
  pythonValue,
  requestOf,
  requestSamples,
  shellUrl,
  type RequestLanguage,
} from "./requests";
import { OPERATIONS, type Operation } from "./spec";
import { testWithTool } from "./tools";

const operation = (id: string): Operation => {
  const found = OPERATIONS.find((candidate) => candidate.id === id);
  if (found === undefined) throw new Error(`No operation ${id}`);
  return found;
};

const sample = (op: Operation, language: RequestLanguage): string =>
  requestSamples(op).find((candidate) => candidate.language === language)?.code ?? "";

/** Runs a checker on the code and gives back what it wrote on failure, or "" when it passed. */
const check = (command: string, args: readonly string[], code: string): string => {
  const result = spawnSync(command, args, { input: code, encoding: "utf8" });
  if (result.error !== undefined) throw result.error;
  return result.status === 0 ? "" : `${result.stderr}${result.stdout}`;
};

const withPython = testWithTool("python3");
const withGofmt = testWithTool("gofmt");

const EVERY = OPERATIONS.map((candidate) => [candidate.id, candidate] as const);

describe("the session cookie", () => {
  it("is the name the OpenAPI document's security scheme gives", () => {
    expect(SESSION_COOKIE).toBe(openApi.components.securitySchemes.session.name);
    expect(SESSION_COOKIE).not.toBe("");
  });
});

describe("requestOf", () => {
  it.each([
    ["getHealth", "GET", "/api/health", false, false, false],
    ["postKeys", "POST", "/api/keys", true, true, true],
    ["deleteKeysId", "DELETE", "/api/keys/<id>", true, true, false],
    ["patchKeysId", "PATCH", "/api/keys/<id>", true, true, true],
    ["getAudit", "GET", "/api/audit?limit=2", true, false, false],
  ])("%s is %s %s, session %s, write %s, body %s", (id, method, path, session, write, body) => {
    const data = requestOf(operation(id));
    expect(data).toMatchObject({ method, path, session, write });
    expect(data.body !== undefined).toBe(body);
  });
});

describe("the example request", () => {
  it("in curl is what the page has always shown", () => {
    expect(curlOf(operation("getHealth"))).toBe(`curl "$DAVLOOM_URL/api/health"`);
    expect(sample(operation("getHealth"), "curl")).toBe(curlOf(operation("getHealth")));
  });

  it.each([
    [
      "js",
      [
        "const url = `${process.env.DAVLOOM_URL}/api/keys/<id>`;",
        "// On an https:// address the server names the cookie with the __Secure- prefix.",
        `const cookie = (process.env.DAVLOOM_URL.startsWith("https://") ? "__Secure-" : "") + "${SESSION_COOKIE}";`,
        "const response = await fetch(url, {",
        '  method: "DELETE",',
        "  headers: {",
        "    cookie: `${cookie}=${process.env.DAVLOOM_SESSION}`,",
        "    origin: process.env.DAVLOOM_URL,",
        '    "content-type": "application/json",',
        "  },",
        "});",
        "console.log(response.status, await response.text());",
      ],
    ],
    [
      "python",
      [
        "import os",
        "",
        "import requests",
        "",
        'base = os.environ["DAVLOOM_URL"]',
        'url = base + "/api/keys/<id>"',
        "# On an https:// address the server names the cookie with the __Secure- prefix.",
        `cookie = ("__Secure-" if base.startswith("https://") else "") + "${SESSION_COOKIE}"`,
        "response = requests.request(",
        '    "DELETE",',
        "    url,",
        '    cookies={cookie: os.environ["DAVLOOM_SESSION"]},',
        '    headers={"origin": base, "content-type": "application/json"},',
        ")",
        "print(response.status_code, response.text)",
      ],
    ],
  ] as const)("in %s deletes a key with the session and the origin", (language, lines) => {
    expect(sample(operation("deleteKeysId"), language)).toBe(lines.join("\n"));
  });

  it.each(EVERY)("of %s says the same call in every language", (_id, op) => {
    const data = requestOf(op);
    const path = data.path.split("?")[0] ?? "";
    const samples = requestSamples(op);
    expect(samples.map((item) => item.label)).toEqual(["curl", "JavaScript", "Python", "Go"]);
    for (const { code, language } of samples) {
      expect(code, language).toContain(path);
      expect(code.includes(data.method) || (language === "curl" && data.method === "GET")).toBe(
        true,
      );
      // The session cookie, the origin header and the content type go exactly where they are needed.
      const session = language === "curl" ? "jar.txt" : SESSION_COOKIE;
      expect(code.includes(session), `${language} session`).toBe(data.session);
      expect(/origin/i.test(code), `${language} origin`).toBe(data.write);
      // Python's `json=` names the content type itself.
      expect(
        code.includes("application/json") || (language === "python" && code.includes("json=")),
        `${language} content type`,
      ).toBe(data.write);
    }
  });

  it.each(EVERY)("of %s carries the body the page shows", (_id, op) => {
    const { body } = requestOf(op);
    if (body === undefined) return;
    const javascript = sample(op, "js");
    const json = javascript.slice(
      javascript.indexOf("JSON.stringify(") + 15,
      javascript.indexOf("),\n});"),
    );
    expect(JSON.parse(json)).toEqual(body);
    const go = sample(op, "go");
    const raw = /strings\.NewReader\(`([\s\S]*?)`\)/.exec(go)?.[1] ?? "";
    expect(raw).toBe(JSON.stringify(body, null, 2));
  });

  it("in JavaScript is code a runtime compiles, for every operation", () => {
    for (const op of OPERATIONS) {
      // The body of an async function, as a module's top level that awaits; compiled, never run.
      expect(() => new Script(`(async () => {\n${sample(op, "js")}\n})`), op.id).not.toThrow();
    }
  });

  withPython("in Python is code Python parses, for every operation", () => {
    const program = OPERATIONS.map(
      (op) => `ast.parse(${JSON.stringify(sample(op, "python"))}, ${JSON.stringify(op.id)})`,
    ).join("\n");
    expect(check("python3", ["-c", `import ast, sys\nexec(sys.stdin.read())`], program)).toBe("");
  });

  withGofmt("in Go is code gofmt reads and leaves as it is, for every operation", () => {
    for (const op of OPERATIONS) {
      const code = `${sample(op, "go")}\n`;
      expect(check("gofmt", ["-e"], code), op.id).toBe("");
      expect(spawnSync("gofmt", [], { input: code, encoding: "utf8" }).stdout, op.id).toBe(code);
    }
  });
});

const json = fc.jsonValue({ maxDepth: 3 });

describe("pythonValue", () => {
  it.each([
    [null, "None"],
    [true, "True"],
    [false, "False"],
    [3, "3"],
    ['a"b', '"a\\"b"'],
    [[1, "x", null], '[1, "x", None]'],
    [{}, "{}"],
    [{ a: 1, b: [true] }, '{\n    "a": 1,\n    "b": [True],\n}'],
  ])("writes %j as %s", (value, literal) => {
    expect(pythonValue(value)).toBe(literal);
  });

  it.each([[undefined], [() => 1], [Symbol("s")]])("refuses %s, which is not JSON", (value) => {
    expect(() => pythonValue(value)).toThrow("Not JSON");
  });

  withPython("writes any JSON value as a literal Python reads back as the same value", () => {
    const values = fc.sample(json, 200);
    const program = values
      .map(
        (value) =>
          `assert ${pythonValue(value)} == json.loads(${JSON.stringify(JSON.stringify(value))})`,
      )
      .join("\n");
    expect(check("python3", ["-c", "import json, sys\nexec(sys.stdin.read())"], program)).toBe("");
  });
});

describe("goString", () => {
  it.each([
    ["{}", "`{}`"],
    ['{"a": "b"}', '`{"a": "b"}`'],
    ["a\nb\tc", "`a\nb\tc`"],
    ["名字 😀", "`名字 😀`"],
    ["a`b", '"a`b"'],
    ["a\r\nb", '"a\\x0d\\x0ab"'],
    ["a\u0000b", '"a\\x00b"'],
    ["﻿a", '"\\ufeffa"'],
    ["名\ud800", '"\\u540d\\ufffd"'],
    ["😀\udc00", '"\\U0001f600\\ufffd"'],
    ['"\\', '`"\\`'],
  ])("writes %j as %s", (text, literal) => {
    expect(goString(text)).toBe(literal);
  });

  it("uses a raw string for printable text without a backquote, as it is", () => {
    fc.assert(
      fc.property(fc.string(), (text) => {
        const literal = goString(text);
        expect(literal.startsWith("`")).toBe(!text.includes("`"));
        if (literal.startsWith("`")) expect(literal.slice(1, -1)).toBe(text);
      }),
    );
  });
});

describe("shellUrl", () => {
  it.each([
    ["/api/keys/<id>", '"$DAVLOOM_URL/api/keys/<id>"'],
    ["/a b?x=1&y=2", '"$DAVLOOM_URL/a b?x=1&y=2"'],
    ["/$HOME", `"$DAVLOOM_URL"'/$HOME'`],
    ["/it's `x` \\ !", `"$DAVLOOM_URL"'/it'\\''s \`x\` \\ !'`],
    ["name", `"$DAVLOOM_URL"'name'`],
    ["", '"$DAVLOOM_URL"'],
  ])("writes %j as %s", (path, word) => {
    expect(shellUrl(path)).toBe(word);
  });
});

describe("jsUrl", () => {
  it.each([
    ["/api/keys", "`${process.env.DAVLOOM_URL}/api/keys`"],
    ["/a`b\\c${d}$e", "`${process.env.DAVLOOM_URL}/a\\`b\\\\c\\${d}$e`"],
    ["/a\rb", "`${process.env.DAVLOOM_URL}/a\\rb`"],
  ])("writes %j as %s", (path, literal) => {
    expect(jsUrl(path)).toBe(literal);
  });
});
