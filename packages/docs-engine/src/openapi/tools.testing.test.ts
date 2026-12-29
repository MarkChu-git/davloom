import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { guarded, inCi, onPath, testWithTool, toolDecision } from "./tools.testing";

describe("toolDecision", () => {
  it.each([
    [true, false, { action: "run" }],
    [true, true, { action: "run" }],
    [false, false, { action: "skip", reason: "go is not on PATH; install it to run this test" }],
    [false, true, { action: "fail", reason: "go is not on PATH, and CI must run this test" }],
  ])("for go present %s, in CI %s, is %j", (present, ci, decision) => {
    expect(toolDecision("go", present, ci)).toEqual(decision);
  });
});

describe("inCi", () => {
  it.each([
    [{}, false],
    [{ CI: "" }, false],
    [{ CI: "false" }, false],
    [{ CI: "true" }, true],
    [{ CI: "1" }, true],
  ])("for %j is %s", (env, ci) => {
    expect(inCi(env)).toBe(ci);
  });
});

describe("onPath", () => {
  const directory = mkdtempSync(join(tmpdir(), "davloom-tools-"));
  afterAll(() => rmSync(directory, { recursive: true, force: true }));
  writeFileSync(join(directory, "davloom-tool"), "");

  it.each([
    ["davloom-tool", `${delimiter}${directory}`, true],
    ["davloom-missing", directory, false],
    ["davloom-tool", "", false],
  ])("finds %s on %j: %s", (tool, path, found) => {
    expect(onPath(tool, path)).toBe(found);
  });
});

describe("testWithTool", () => {
  testWithTool("go", { action: "run" })("runs a test whose tool is there", () => {
    expect(true).toBe(true);
  });
  testWithTool("go", {
    action: "skip",
    reason: "go is not on PATH; install it to run this test",
  })("skips a test whose tool is missing outside CI", () => {
    throw new Error("a skipped test ran");
  });
  it("fails the body of a test whose tool is missing in CI, with the reason, and runs it else", () => {
    let runs = 0;
    const body = () => (runs += 1);
    expect(guarded(toolDecision("go", false, true), body)).toThrow(
      "go is not on PATH, and CI must run this test",
    );
    expect(runs).toBe(0);
    expect(guarded(toolDecision("go", true, true), body)()).toBe(1);
  });
});
