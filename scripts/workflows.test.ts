import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";

const root = fileURLToPath(new URL("..", import.meta.url));

type Step = { name?: string; id?: string; run?: string; if?: string };
type Job = { needs?: string | string[]; steps: Step[] };

// JSON.parse returns `any`, so the workflow's shape is declared once here, not asserted.
const jobsOf = (file: string): Record<string, Job> => {
  const workflow: { jobs: Record<string, Job> } = JSON.parse(
    JSON.stringify(Bun.YAML.parse(readFileSync(join(root, file), "utf8"))),
  );
  return workflow.jobs;
};

const stepOf = (file: string, job: string, name: string): Step => {
  const step = jobsOf(file)[job]?.steps.find((candidate) => candidate.name === name);
  if (!step) {
    throw new Error(`${file}: job ${job} has no step named ${name}`);
  }
  return step;
};

const needsOf = (file: string, job: string): string[] => [jobsOf(file)[job]?.needs ?? []].flat();

const git = (cwd: string, ...args: string[]): string => {
  const result = spawnSync(
    "git",
    ["-c", "user.name=t", "-c", "user.email=t@example.com", ...args],
    {
      cwd,
      encoding: "utf8",
    },
  );
  if (result.status !== 0) {
    throw new Error(result.stderr);
  }
  return result.stdout.trim();
};

const scratch = mkdtempSync(join(tmpdir(), "davloom-workflows-"));
afterAll(() => rmSync(scratch, { recursive: true, force: true }));

const bash = (script: string, env: Record<string, string>, cwd = scratch) =>
  spawnSync("bash", ["-eo", "pipefail", "-c", script], {
    cwd,
    env: { PATH: process.env["PATH"] ?? "", HOME: scratch, ...env },
    encoding: "utf8",
  });

describe("deploy.yml: the Cloudflare secrets check", () => {
  const { run = "" } = stepOf(
    ".github/workflows/deploy.yml",
    "cloudflare",
    "Check for the Cloudflare secrets",
  );

  const check = (event: string, token: string, account: string) => {
    const output = join(scratch, `output-${event}-${token}-${account}`);
    writeFileSync(output, "");
    const result = bash(run, {
      GITHUB_EVENT_NAME: event,
      GITHUB_OUTPUT: output,
      CLOUDFLARE_API_TOKEN: token,
      CLOUDFLARE_ACCOUNT_ID: account,
    });
    return { ...result, output: readFileSync(output, "utf8") };
  };

  it.each([
    ["", ""],
    ["token", ""],
    ["", "account"],
  ])("fails a manual run when the token is %j and the account is %j", (token, account) => {
    const result = check("workflow_dispatch", token, account);
    expect(result.status).not.toBe(0);
    expect(result.stdout + result.stderr).toMatch(/::error::.*CLOUDFLARE_API_TOKEN/);
    expect(result.output).toBe("");
  });

  it.each([
    ["", ""],
    ["token", ""],
    ["", "account"],
  ])(
    "lets a push skip with a notice when the token is %j and the account is %j",
    (token, account) => {
      const result = check("push", token, account);
      expect(result.status).toBe(0);
      expect(result.stdout).toMatch(/::notice::/);
      expect(result.output).toBe("");
    },
  );

  it.each(["push", "workflow_dispatch"])("lets a %s with both secrets deploy", (event) => {
    const result = check(event, "token", "account");
    expect(result.status).toBe(0);
    expect(result.output).toBe("present=true\n");
  });
});

describe("deploy.yml: the migration guard", () => {
  it("runs before the migrations are applied, on every deploy that applies them", () => {
    const { steps } = jobsOf(".github/workflows/deploy.yml")["cloudflare"] ?? { steps: [] };
    const guard = steps.findIndex((step) => step.run?.includes("scripts/check-migrations.ts"));
    const apply = steps.findIndex((step) => step.run?.includes("d1 migrations apply"));
    expect(guard).toBeGreaterThanOrEqual(0);
    expect(guard).toBeLessThan(apply);
    expect(steps[guard]?.if).toBe(steps[apply]?.if);
  });
});

describe("release.yml: only a commit on main publishes", () => {
  const FILE = ".github/workflows/release.yml";

  it("makes publish and release wait for the check", () => {
    expect(needsOf(FILE, "publish")).toContain("on-main");
    expect(needsOf(FILE, "release")).toContain("on-main");
  });

  const { run = "" } = stepOf(FILE, "on-main", "Check that the tagged commit is on main");

  // A clone whose origin has main at commit "tip", an older main commit "base", and a commit
  // "stray" that sits on a side branch only.
  const repo = join(scratch, "release");
  const origin = join(repo, "origin.git");
  const work = join(repo, "work");
  mkdirSync(origin, { recursive: true });
  git(origin, "init", "--bare", "-b", "main");
  git(repo, "clone", origin, work);
  git(work, "checkout", "-b", "main");
  const commit = (message: string): string => {
    writeFileSync(join(work, "file"), message);
    git(work, "add", "file");
    git(work, "commit", "-m", message);
    return git(work, "rev-parse", "HEAD");
  };
  const base = commit("base");
  const stray = (() => {
    git(work, "checkout", "-b", "side");
    const sha = commit("stray");
    git(work, "checkout", "main");
    return sha;
  })();
  const tip = commit("tip");
  git(work, "push", "origin", "main", "side");
  git(work, "fetch", "origin");

  it.each([
    ["the tip of main", () => tip, 0],
    ["an older commit of main", () => base, 0],
    ["a commit on a side branch only", () => stray, 1],
    ["a commit that does not exist", () => "0".repeat(40), 1],
  ])("%s exits %i", (_name, sha, status) => {
    const result = bash(run, { GITHUB_SHA: sha() }, work);
    expect(result.status).toBe(status);
    if (status !== 0) {
      expect(result.stdout + result.stderr).toMatch(/::error::/);
    }
  });
});
