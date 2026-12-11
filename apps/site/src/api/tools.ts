import { existsSync } from "node:fs";
import { delimiter, join } from "node:path";
import { it } from "vitest";

// Some tests of the example requests run them with tools outside Bun: sh, python3, go and gofmt.
// On a machine without one, those tests are skipped and say why. In CI a missing tool fails them
// instead, so the checks never go unrun there without anyone noticing.

/** What a test that needs an outside tool does: run, or skip or fail for the reason given. */
export type ToolDecision =
  | { readonly action: "run" }
  | { readonly action: "skip" | "fail"; readonly reason: string };

/** What a test that needs `tool` does, given whether the tool is there and whether this is CI. */
export const toolDecision = (tool: string, present: boolean, ci: boolean): ToolDecision => {
  if (present) return { action: "run" };
  return ci
    ? { action: "fail", reason: `${tool} is not on PATH, and CI must run this test` }
    : { action: "skip", reason: `${tool} is not on PATH; install it to run this test` };
};

/** Whether a program named `tool` is in a directory on PATH. */
export const onPath = (tool: string, path: string = process.env["PATH"] ?? ""): boolean =>
  path
    .split(delimiter)
    .filter((directory) => directory !== "")
    .some((directory) => existsSync(join(directory, tool)));

/** Whether the tests run in CI, as every CI service says by setting `CI`. */
export const inCi = (env: Record<string, string | undefined> = process.env): boolean =>
  (env["CI"] ?? "") !== "" && env["CI"] !== "false";

/** What a test that needs `tool` does on this machine. */
export const needTool = (tool: string): ToolDecision => toolDecision(tool, onPath(tool), inCi());

/** A test's body behind its decision: in CI, with the tool missing, it fails with the reason. */
export const guarded = (decision: ToolDecision, body: () => unknown) => (): unknown => {
  if (decision.action === "fail") throw new Error(decision.reason);
  return body();
};

/**
 * A test that needs `tool`: run as it is, skipped with the reason in its name, or failed with the
 * reason, as `decision` says.
 */
export const testWithTool =
  (tool: string, decision: ToolDecision = needTool(tool)) =>
  (name: string, body: () => unknown): void => {
    if (decision.action === "skip") it.skip(`${name} (skipped: ${decision.reason})`, body);
    else it(name, guarded(decision, body));
  };
