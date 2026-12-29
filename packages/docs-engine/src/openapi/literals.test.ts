import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Script } from "node:vm";
import * as fc from "fast-check";
import { afterAll, describe, expect, it } from "vitest";
import {
  BASE,
  goQuoted,
  goString,
  goText,
  jsText,
  pythonString,
  pythonText,
  pythonValue,
  shellSingle,
  shellText,
  withBase,
  type Text,
} from "./literals";
import { needTool, testWithTool } from "./tools.testing";

const work = mkdtempSync(join(tmpdir(), "docs-engine-literals-"));
afterAll(() => rmSync(work, { recursive: true, force: true }));

const withPython = testWithTool("python3");
const withShell = testWithTool("sh");
const GO = needTool("go");
const withGo = testWithTool("go", GO);

/** Runs a checker on the code and gives back what it wrote on failure, or "" when it passed. */
const check = (command: string, args: readonly string[], code: string): string => {
  const result = spawnSync(command, args, { input: code, encoding: "utf8" });
  if (result.error !== undefined) throw result.error;
  return result.status === 0 ? "" : `${result.stderr}${result.stdout}`;
};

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

const URL: Text = [{ env: "API_URL" }, "/pets"];

describe("shellText", () => {
  it.each<[Text, string]>([
    [[{ env: "U" }, "/keys/<id>"], '"$U/keys/<id>"'],
    [[{ env: "U" }, "/a b?x=1&y=2"], '"$U/a b?x=1&y=2"'],
    [[{ env: "U" }, "/$HOME"], `"$U"'/$HOME'`],
    [[{ env: "U" }, "/it's `x` \\ !"], `"$U"'/it'\\''s \`x\` \\ !'`],
    [[{ env: "U" }, "name"], `"$U"'name'`],
    [[{ env: "U" }], '"$U"'],
    [["Bearer ", { env: "T" }], '"Bearer $T"'],
    [["", "a", "", "b"], "'ab'"],
    [[], "''"],
  ])("writes %j as %s", (text, word) => {
    expect(shellText(text)).toBe(word);
  });
});

describe("jsText", () => {
  it.each<[Text, string]>([
    [URL, "`${process.env.API_URL}/pets`"],
    [[{ env: "U" }, "/a`b\\c${d}$e"], "`${process.env.U}/a\\`b\\\\c\\${d}$e`"],
    [[{ env: "U" }, "/a\rb"], "`${process.env.U}/a\\rb`"],
    [["cost: $", { env: "U" }], "`cost: \\$${process.env.U}`"],
    [[{ env: "U" }], "process.env.U"],
    [["a`b"], '"a`b"'],
    [[], '""'],
  ])("writes %j as %s", (text, literal) => {
    expect(jsText(text)).toBe(literal);
  });
});

describe("the address of the API", () => {
  it("is a variable of the example in Python and Go, and written out where there is none", () => {
    expect(pythonText([BASE, "/x"])).toBe('base + "/x"');
    expect(goText([BASE, "/x"], " + ")).toBe('base + "/x"');
    expect([pythonText([]), goText([])]).toEqual(['""', '""']);
    expect(withBase([BASE, "/x"], "https://a")).toEqual(["https://a/x"]);
    expect(withBase([BASE, "/x"], { env: "U" })).toEqual([{ env: "U" }, "/x"]);
  });
});

/** Texts of literals with values of the environment before, between and after them. */
const texts = samples.map((text, index): Text => {
  const next = samples[(index + 1) % samples.length] ?? "";
  return (
    [
      [{ env: "V" }, text, { env: "V" }, next],
      [text, { env: "V" }],
      [text, next],
    ][index % 3] ?? []
  );
});
const VALUE = "v'\"$`\\é";
const read = (text: Text): string =>
  text.map((part) => (typeof part === "string" ? part : VALUE)).join("");

const hasNul = (text: Text) => read(text).includes("\u0000");

describe("the literals and texts, read back by each language", () => {
  withShell("in the shell are what was written", () => {
    // A shell word cannot hold NUL; everything else, a lone surrogate included, goes as UTF-8.
    const words = texts.filter((text) => !hasNul(text));
    const script = words
      .flatMap((text) => [shellText(text), shellSingle(read(text))])
      .map((word) => `printf '%s' ${word} | od -An -v -tx1 | tr -d ' \\n'; echo`)
      .join("\n");
    const lines = run("sh", ["-c", script], { env: { V: VALUE } }).split("\n");
    words.forEach((text, index) => {
      // Half a pair on each side of a join makes a whole one only where one literal holds both.
      const wanted = text.map((part) => (typeof part === "string" ? part : VALUE)).join("");
      expect(lines[index * 2], JSON.stringify(text)).toBe(utf8Hex(wanted));
      expect(lines[index * 2 + 1], JSON.stringify(text)).toBe(utf8Hex(wanted));
    });
  });

  it("in JavaScript are what was written", () => {
    for (const text of texts) {
      const value: unknown = new Script(jsText(text)).runInNewContext({
        process: { env: { V: VALUE } },
      });
      expect(value).toBe(read(text));
    }
  });

  withPython("in Python are what was written", () => {
    const lines = texts.map((text) => `print(json.dumps(${pythonText(text)}))`);
    const program = ["import json, os", ...lines].join("\n");
    const out = run("python3", ["-c", program], { env: { V: VALUE, PYTHONUTF8: "1" } });
    const values = out
      .trim()
      .split("\n")
      .map((line): unknown => JSON.parse(line));
    expect(values).toEqual(texts.map(read));
    expect(pythonString("é")).toBe('"\\xe9"');
  });

  withGo("in Go are what UTF-8 sends for them", () => {
    const lines = [
      ...samples.flatMap((text) => [goQuoted(text), goString(text)]),
      ...texts.map((text) => goText(text)),
    ].map((literal) => `\tfmt.Println(hex.EncodeToString([]byte(${literal})))`);
    const file = join(work, "main.go");
    writeFileSync(
      file,
      `package main\n\nimport (\n\t"encoding/hex"\n\t"fmt"\n\t"os"\n)\n\nvar _ = os.Args\n\nfunc main() {\n${lines.join("\n")}\n}\n`,
    );
    const out = run("go", ["run", file], { env: { V: VALUE } }).split("\n");
    samples.forEach((text, index) => {
      expect(out[index * 2], JSON.stringify(text)).toBe(utf8Hex(text));
      expect(out[index * 2 + 1], JSON.stringify(text)).toBe(utf8Hex(text));
    });
    texts.forEach((text, index) => {
      expect(out[samples.length * 2 + index], JSON.stringify(text)).toBe(utf8Hex(read(text)));
    });
  });
});
