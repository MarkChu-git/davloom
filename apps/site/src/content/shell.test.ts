import { describe, expect, it } from "vitest";
import { shell, tokenizeShell } from "./shell";

/** The painted words of `code`, as `type:text`. */
const painted = (code: string): string[] =>
  tokenizeShell(code).map(({ type, start, end }) => `${type}:${code.slice(start, end)}`);

describe("tokenizeShell", () => {
  it.each([
    ["docker compose up -d", ["function:docker", "attribute:-d"]],
    [
      "a | b && c; d",
      [
        "function:a",
        "operator:|",
        "function:b",
        "operator:&&",
        "function:c",
        "operator:;",
        "function:d",
      ],
    ],
    ["# note\nls", ["comment:# note", "function:ls"]],
    ["echo \"a b\" 'c'", ["function:echo", 'string:"a b"', "string:'c'"]],
    ["rclone ls x --flag=1", ["function:rclone", "attribute:--flag", "punctuation:=", "number:1"]],
    ["FOO=bar run", ["property:FOO", "punctuation:="]],
    ["echo $HOME ${X} $1", ["function:echo", "variable:$HOME", "variable:${X}", "variable:$1"]],
    ["url=https://<host>/dav", ["property:url", "punctuation:=", "constant:<host>"]],
    [
      "if x; then y; fi",
      [
        "keyword:if",
        "function:x",
        "operator:;",
        "keyword:then",
        "function:y",
        "operator:;",
        "keyword:fi",
      ],
    ],
    [
      "pass=$(rclone obscure k)",
      ["property:pass", "punctuation:=", "operator:$(", "function:rclone", "punctuation:)"],
    ],
  ])("paints %j", (code, expected) => {
    expect(painted(code)).toEqual(expected);
  });

  it("keeps a continued line's first word out of command position", () => {
    expect(painted("run \\\n  image")).toEqual(["function:run", "punctuation:\\"]);
  });

  it("begins a command on the line after a finished one", () => {
    expect(painted("a\n  b")).toEqual(["function:a", "function:b"]);
  });

  it("paints nothing for empty code", () => {
    expect(tokenizeShell("")).toEqual([]);
  });

  it("names the fences it handles", () => {
    expect(shell.identifiers).toEqual(expect.arrayContaining(["bash", "sh"]));
  });
});
