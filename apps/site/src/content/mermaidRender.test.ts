import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { renderMermaid } from "@davloom/docs-engine/build";
import { chromium } from "playwright-core";
import { afterAll, describe, expect, it } from "vitest";
import { MERMAID_SETTINGS } from "./mermaidSettings";

// Real diagrams drawn by the real Mermaid in headless Chromium, as the site's build draws them:
// each kind Mermaid numbers its ids for must give the same ids in the light and the dark drawing,
// or the two cannot be made one SVG and a build that must draw every diagram fails. Where no
// Chromium is installed (the unit tests of CI), the site job's build and its e2e spec cover it.

const executablePath = process.env["DAVLOOM_CHROMIUM_PATH"] ?? chromium.executablePath();
const hasChromium = existsSync(executablePath);

const SITE = fileURLToPath(new URL("../..", import.meta.url));
const cacheDir = mkdtempSync(join(tmpdir(), "site-mermaid-"));
afterAll(() => rmSync(cacheDir, { recursive: true, force: true }));

const DIAGRAMS = {
  sequence: `sequenceDiagram
  accTitle: A PUT
  participant C as Client
  participant W as Worker
  C->>W: PUT /dav/a.txt
  W-->>C: 201 Created
  Note over C,W: The key is checked first`,
  class: `classDiagram
  class Storage {
    +get(path) Blob
    +put(path, blob)
  }
  class D1Storage
  Storage <|-- D1Storage
  Storage <|-- R2Storage`,
  gitGraph: `gitGraph
  commit
  branch feature
  checkout feature
  commit
  checkout main
  merge feature`,
  sankey: `sankey-beta
Requests,GET,60
Requests,PUT,30
Requests,PROPFIND,10`,
  flowchart: `flowchart LR
  a[Client] --> b{Key valid?}
  b -->|yes| c[(Storage)]`,
};

describe.skipIf(!hasChromium)("real Mermaid diagrams drawn for the build", () => {
  it("draws each kind as one SVG for both color modes", async () => {
    const sources = Object.values(DIAGRAMS);
    const drawn = await renderMermaid({
      root: SITE,
      sources,
      settings: MERMAID_SETTINGS,
      cacheDir,
      executablePath,
      required: true,
    });
    for (const [kind, source] of Object.entries(DIAGRAMS)) {
      const svg = drawn[source] ?? "";
      expect(svg.startsWith("<svg"), kind).toBe(true);
      expect(svg, kind).toContain("light-dark(");
      expect(svg, kind).not.toContain("<script");
    }
    // The same text is drawn the same, whichever diagrams were drawn before it.
    const again = await renderMermaid({
      root: SITE,
      sources: [DIAGRAMS.sequence],
      settings: MERMAID_SETTINGS,
      cacheDir: join(cacheDir, "again"),
      executablePath,
      required: true,
    });
    expect(again[DIAGRAMS.sequence]).toBe(drawn[DIAGRAMS.sequence]);
  }, 180_000);
});
