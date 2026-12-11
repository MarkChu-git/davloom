import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_SETTINGS } from "../mermaid/config";
import {
  asDrawing,
  asServedScript,
  BROWSER_DRAW,
  DIAGRAMS_MODULE,
  docsMermaid,
  MermaidBuildError,
  mermaidFiles,
  mermaidPackage,
  renderMermaid,
  RUNTIME_MODULE,
  type RenderBrowser,
  type RenderPage,
} from "./mermaid";

const made: string[] = [];
const scratch = () => {
  const dir = mkdtempSync(join(tmpdir(), "docs-engine-mermaid-"));
  made.push(dir);
  return dir;
};
afterEach(() => {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
  vi.restoreAllMocks();
});

const write = (file: string, text: string) => {
  mkdirSync(join(file, ".."), { recursive: true });
  writeFileSync(file, text);
};

/** The chunks of the fake Mermaid's ES module build. */
const CHUNKS = ["chunk-b.mjs", "chunk-a.mjs", "chunk-a.mjs.map"];

/**
 * A host's directory with a fake `mermaid` (its version, its scripts) and a fake `playwright-core`
 * whose Chromium is the browser a test puts on `globalThis`.
 */
const hostDir = (options: { mermaid?: boolean | string; playwright?: boolean } = {}) => {
  const root = scratch();
  write(join(root, "package.json"), '{"name":"host"}');
  if (options.mermaid !== false) {
    const version = typeof options.mermaid === "string" ? options.mermaid : '"9.9.9"';
    const dir = join(root, "node_modules", "mermaid");
    write(join(dir, "package.json"), `{"name":"mermaid","version":${version}}`);
    write(join(dir, "dist", "mermaid.min.js"), "window.mermaid = {};");
    write(
      join(dir, "dist", "mermaid.esm.min.mjs"),
      'import{a}from"./chunks/mermaid.esm.min/chunk-a.mjs";export default a;\n//# sourceMappingURL=mermaid.esm.min.mjs.map',
    );
    for (const chunk of CHUNKS) {
      write(join(dir, "dist", "chunks", "mermaid.esm.min", chunk), `export const a = "${chunk}";`);
    }
  }
  if (options.playwright === true) {
    const dir = join(root, "node_modules", "playwright-core");
    write(join(dir, "package.json"), '{"name":"playwright-core","main":"index.mjs"}');
    write(
      join(dir, "index.mjs"),
      "export const chromium = { launch: async (options) => { globalThis.docsEngineLaunched = options; return globalThis.docsEngineBrowser(); } };",
    );
  }
  const fonts = join(root, "fonts");
  write(join(fonts, "index.css"), "@font-face{font-family:F;src:url(./f.woff2)}");
  write(join(fonts, "f.woff2"), "font");
  write(join(root, "secret.css"), "secret");
  return { root, stylesheet: join(fonts, "index.css"), fonts };
};

type Handler = Parameters<RenderPage["route"]>[1];

/**
 * A browser whose page draws like Mermaid: a box in the configuration's primary color, in a group
 * whose id comes from a counter that, as Mermaid's own, keeps counting until the page is loaded
 * again. `draw` changes what the page gives back for a diagram's text.
 */
const fakeBrowser = (draw?: (source: string, color: string, dark: boolean) => unknown) => {
  const seen = {
    launched: 0,
    closed: 0,
    loads: 0,
    scripts: [] as string[],
    drawn: [] as string[],
  };
  let handler: Handler | undefined;
  let counter = 0;
  const page: RenderPage = {
    route: async (_url, next) => {
      handler = next;
    },
    goto: async () => {
      seen.loads++;
      counter = 0;
    },
    addScriptTag: async ({ path }) => {
      seen.scripts.push(path);
    },
    evaluate: async (expression) => {
      expect(expression.startsWith(`(${BROWSER_DRAW})(`)).toBe(true);
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the arguments renderMermaid wrote
      const args = JSON.parse(expression.slice(BROWSER_DRAW.length + 3, -1)) as {
        source: string;
        id: string;
        config: { themeVariables: { primaryColor: string; darkMode: boolean } };
      };
      seen.drawn.push(args.source);
      const { primaryColor, darkMode } = args.config.themeVariables;
      if (draw !== undefined) return draw(args.source, primaryColor, darkMode);
      const actor = `actor${counter++}`;
      return `<svg id="${args.id}" viewBox="0 0 100 20"><g id="${actor}"><rect fill="${primaryColor}"/></g><script>x</script></svg>`;
    },
  };
  const browser: RenderBrowser = {
    newPage: async () => page,
    close: async () => {
      seen.closed++;
    },
  };
  const launch = async () => {
    seen.launched++;
    return browser;
  };
  const request = async (path: string) => {
    if (handler === undefined) throw new Error("No route");
    let response: { status?: number; contentType?: string; body: string | Buffer } | undefined;
    await handler({
      request: () => ({ url: () => `https://docs-engine-mermaid.invalid${path}` }),
      fulfill: async (value) => {
        response = value;
      },
    });
    return response;
  };
  return { launch, seen, request };
};

/** A browser that cannot be started, as when Playwright installed none. */
const launch = () => Promise.reject(new Error("Executable doesn't exist\nat /x"));

describe("renderMermaid", () => {
  it("draws nothing, and starts no browser, for no diagram", async () => {
    const browser = fakeBrowser();
    expect(
      await renderMermaid({ root: hostDir().root, sources: [], launch: browser.launch }),
    ).toEqual({});
    expect(browser.seen.launched).toBe(0);
  });

  it("draws each diagram once, cleaned and in both modes, then keeps it", async () => {
    const { root, stylesheet } = hostDir();
    const browser = fakeBrowser();
    const options = {
      root,
      sources: ["graph TD", "graph LR", "graph TD"],
      stylesheets: [stylesheet],
      launch: browser.launch,
    };
    const drawn = await renderMermaid(options);
    expect(Object.keys(drawn)).toEqual(["graph TD", "graph LR"]);
    expect(drawn["graph TD"]).toContain("light-dark(#ffffff, #1e1e1e)");
    expect(drawn["graph TD"]).not.toContain("script");
    expect(browser.seen).toMatchObject({
      launched: 1,
      closed: 1,
      // Each drawing in a page loaded for it, so Mermaid's counters start again.
      loads: 4,
      drawn: ["graph TD", "graph TD", "graph LR", "graph LR"],
    });
    expect(drawn["graph TD"]).toContain('id="actor0"');
    expect(browser.seen.scripts).toEqual(
      Array.from({ length: 4 }, () =>
        join(root, "node_modules", "mermaid", "dist", "mermaid.min.js"),
      ),
    );
    // In the host's cache by default.
    expect(readdirSync(join(root, "node_modules", ".cache", "docs-engine-mermaid"))).toHaveLength(
      2,
    );

    // Drawn again from the cache, with no browser.
    const again = fakeBrowser();
    expect(await renderMermaid({ ...options, launch: again.launch })).toEqual(drawn);
    expect(again.seen.launched).toBe(0);
  });

  it.each([
    ["the settings", { settings: { ...DEFAULT_SETTINGS, fontFamily: "Other" } }],
    ["the font", { font: "@font-face{font-family:G}" }],
    ["Mermaid's version", { version: '"9.9.10"' }],
  ])("draws a diagram again when %s change", async (_name, change) => {
    const first = hostDir();
    const cacheDir = join(first.root, "cache");
    const options = {
      root: first.root,
      sources: ["graph TD"],
      stylesheets: [first.stylesheet],
      cacheDir,
    };
    await renderMermaid({ ...options, launch: fakeBrowser().launch });
    const changed = "version" in change ? hostDir({ mermaid: change.version }) : first;
    if ("font" in change) write(first.stylesheet, change.font);
    const browser = fakeBrowser();
    await renderMermaid({
      ...options,
      root: changed.root,
      settings: "settings" in change ? change.settings : undefined,
      launch: browser.launch,
    });
    expect(browser.seen.launched).toBe(1);
  });

  it.each([
    ["the manifest of Mermaid cannot be read", { mermaid: "{" }, "Mermaid is not installed"],
    ["Mermaid names no version", { mermaid: "1" }, "Mermaid is not installed"],
  ])("leaves the diagrams to the browser when %s", async (_name, host, message) => {
    const log = vi.fn();
    const browser = fakeBrowser();
    const { root } = hostDir(host);
    expect(
      await renderMermaid({ root, sources: ["graph TD"], log, launch: browser.launch }),
    ).toEqual({});
    expect(log).toHaveBeenCalledWith(expect.stringContaining(message));
    expect(log).toHaveBeenCalledWith(expect.stringContaining("reader's browser"));
    await expect(
      renderMermaid({ root, sources: ["graph TD"], required: true, launch: browser.launch }),
    ).rejects.toThrow(MermaidBuildError);
  });

  it("leaves the diagrams to the browser when no browser starts", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { root } = hostDir();
    expect(await renderMermaid({ root, sources: ["graph TD"], launch })).toEqual({});
    expect(warn).toHaveBeenCalledWith(
      "No browser could be started to draw 1 diagram(s): Executable doesn't exist. The page draws it in the reader's browser instead.",
    );
    await expect(
      renderMermaid({ root, sources: ["graph TD"], launch, required: true }),
    ).rejects.toThrow("No browser could be started");
  });

  it.each([
    ["gives back no drawing", () => "", "The page gave back no drawing"],
    ["gives back something else", () => ["<svg/>"], "The page gave back no drawing"],
    ["throws Mermaid's error", () => Promise.reject(new Error("Parse error\nmore")), "Parse error"],
    [
      "draws other shapes in the dark mode",
      (_source: string, color: string, dark: boolean) =>
        dark ? `<svg><circle fill="${color}"/></svg>` : `<svg><rect fill="${color}"/></svg>`,
      "other elements",
    ],
    ["throws something else", () => Promise.reject("odd"), "odd"],
  ])("leaves out a diagram whose page %s", async (_name, draw, message) => {
    const log = vi.fn();
    const { root } = hostDir();
    const browser = fakeBrowser((source, color, dark) =>
      source === "bad" ? draw(source, color, dark) : `<svg><g fill="${color}"/></svg>`,
    );
    const drawn = await renderMermaid({
      root,
      sources: ["bad\nline", "good"].map((s) => s.split("\n")[0] ?? ""),
      log,
      launch: browser.launch,
    });
    expect(Object.keys(drawn)).toEqual(["good"]);
    expect(log).toHaveBeenCalledWith(expect.stringContaining('starts "bad" was not drawn'));
    expect(log).toHaveBeenCalledWith(expect.stringContaining(message));
    expect(browser.seen.closed).toBe(1);

    const strict = fakeBrowser((source, color, dark) => draw(source, color, dark));
    await expect(
      renderMermaid({ root, sources: ["bad"], required: true, launch: strict.launch }),
    ).rejects.toThrow(MermaidBuildError);
    expect(strict.seen.closed).toBe(1);
  });

  it("serves the page, the stylesheets and their fonts, and nothing else", async () => {
    const { root, stylesheet, fonts } = hostDir();
    const browser = fakeBrowser();
    await renderMermaid({
      root,
      sources: ["graph TD"],
      stylesheets: [stylesheet],
      launch: browser.launch,
    });
    const page = await browser.request("/");
    expect(page?.contentType).toBe("text/html");
    expect(String(page?.body)).toContain(`<link rel="stylesheet" href="/fs${stylesheet}">`);
    const css = await browser.request(`/fs${stylesheet}`);
    expect(css).toMatchObject({ contentType: "text/css" });
    expect(String(css?.body)).toContain("@font-face");
    expect(await browser.request(`/fs${fonts}/f.woff2`)).toMatchObject({
      contentType: "font/woff2",
    });
    for (const path of [
      `/fs${root}/secret.css`,
      `/fs${fonts}/../secret.css`,
      `/fs${fonts}/%2e%2e/secret.css`,
      `/fs${fonts}/missing.woff2`,
      `/fs${fonts}/index.html`,
      `/fs${fonts}/%E0%A4%A.css`,
      `/other${stylesheet}`,
      "/fs/etc/passwd",
    ]) {
      expect(await browser.request(path), path).toEqual({ status: 404, body: "" });
    }
  });

  it("starts the Chromium of the host's playwright-core", async () => {
    const { root } = hostDir({ playwright: true });
    const browser = fakeBrowser();
    Reflect.set(globalThis, "docsEngineBrowser", browser.launch);
    try {
      await renderMermaid({ root, sources: ["graph TD"], cacheDir: join(root, "a") });
      expect(Reflect.get(globalThis, "docsEngineLaunched")).toEqual({});
      await renderMermaid({
        root,
        sources: ["graph TD"],
        cacheDir: join(root, "b"),
        executablePath: "/opt/chromium",
      });
      expect(Reflect.get(globalThis, "docsEngineLaunched")).toEqual({
        executablePath: "/opt/chromium",
      });
      expect(browser.seen.launched).toBe(2);
    } finally {
      Reflect.deleteProperty(globalThis, "docsEngineBrowser");
      Reflect.deleteProperty(globalThis, "docsEngineLaunched");
    }
  });
});

describe("mermaidPackage", () => {
  it("reads where Mermaid is and its version", async () => {
    const { root } = hostDir();
    const require = createRequire(join(root, "package.json"));
    expect(await mermaidPackage(require)).toEqual({
      dist: join(root, "node_modules", "mermaid", "dist"),
      version: "9.9.9",
    });
  });

  it.each(["1", "null", '{"v":1}'])("refuses a version of %s", async (version) => {
    const { root } = hostDir({ mermaid: version });
    await expect(mermaidPackage(createRequire(join(root, "package.json")))).rejects.toThrow(
      "names no version",
    );
  });
});

describe("asDrawing", () => {
  it("takes an SVG", () => {
    expect(asDrawing("<svg/>")).toBe("<svg/>");
  });

  it.each([[undefined], [""], [["<svg/>"]], [1], [{ svg: "<svg/>" }]])("refuses %j", (value) => {
    expect(() => asDrawing(value)).toThrow("no drawing");
  });
});

describe("asServedScript", () => {
  const names = new Set(["mermaid.esm.min", "chunk-a", "chunk-b"]);

  it.each([
    ['import"./chunks/mermaid.esm.min/chunk-a.mjs"', 'import"./chunks/mermaid.esm.min/chunk-a.js"'],
    ['import("./chunk-b.mjs")', 'import("./chunk-b.js")'],
    ['from"./other.mjs"', 'from"./other.mjs"'],
    ['"chunk-a.mjs","chunk-b.mjs"', '"chunk-a.js","chunk-b.js"'],
    ["a.mjs", "a.mjs"],
    [".mjs", ".mjs"],
    ["no names", "no names"],
    ["x\n//# sourceMappingURL=chunk-a.mjs.map", "x\n"],
    ["x\n//# sourceMappingURL=a.map\ny", "x\n"],
  ])("%j → %j", (code, served) => {
    expect(asServedScript(code, names)).toBe(served);
  });
});

describe("mermaidFiles", () => {
  it("lists the entry, then the chunks in order, without the maps", async () => {
    const { root } = hostDir();
    expect(await mermaidFiles(join(root, "node_modules", "mermaid", "dist"))).toEqual([
      "mermaid.esm.min.mjs",
      "chunks/mermaid.esm.min/chunk-a.mjs",
      "chunks/mermaid.esm.min/chunk-b.mjs",
    ]);
  });
});

const BUILD = { command: "build", base: "/", build: { assetsDir: "assets" } } as const;

const context = (environment?: string) => {
  const watched: string[] = [];
  const emitted: { fileName: string; source: string }[] = [];
  return {
    watched,
    emitted,
    addWatchFile: (id: string) => watched.push(id),
    emitFile: (file: { fileName: string; source: string }) => {
      emitted.push(file);
      return file.fileName;
    },
    environment: environment === undefined ? undefined : { name: environment },
  };
};

const setup = (diagram = "graph TD", settings = DEFAULT_SETTINGS) => {
  const { root } = hostDir();
  const file = join(root, "page.md");
  write(file, `# Page\n\n\`\`\`mermaid\n${diagram}\n\`\`\`\n\n\`\`\`bash\necho\n\`\`\``);
  const browser = fakeBrowser();
  const plugin = docsMermaid({
    root,
    files: [file],
    settings,
    cacheDir: join(root, "cache"),
    launch: browser.launch,
  });
  return { root, file, browser, plugin };
};

/** A value as the plugin writes it into a module: JSON with the characters a script cannot hold escaped. */
const asCode = (value: unknown): string =>
  JSON.stringify(value).replace(
    /[<>/]/g,
    (character) => `\\u00${character.charCodeAt(0).toString(16).toUpperCase()}`,
  );

describe("docsMermaid", () => {
  it("draws a diagram of a file a page includes, given the folder includes read from", async () => {
    const { root } = hostDir();
    const file = join(root, "page.md");
    write(file, "# Page\n\n::include[./part.md]\n");
    write(join(root, "part.md"), "```mermaid\ngraph BT\n```\n");
    const browser = fakeBrowser();
    const options = { root, files: [file], cacheDir: join(root, "cache"), launch: browser.launch };
    const plugin = docsMermaid({ ...options, includeRoot: root });
    expect(await plugin.load.call(context(), `\0${DIAGRAMS_MODULE}`)).toContain('"graph BT":');
    // Without the folder the file is read as it is, its include a line of text.
    const raw = docsMermaid(options);
    expect(await raw.load.call(context(), `\0${DIAGRAMS_MODULE}`)).not.toContain("graph BT");
  });

  it.each([
    [DIAGRAMS_MODULE, `\0${DIAGRAMS_MODULE}`],
    [RUNTIME_MODULE, `\0${RUNTIME_MODULE}`],
    ["mermaid", undefined],
    ["./page", undefined],
  ])("resolves %s to %s", (id, resolved) => {
    expect(setup().plugin.resolveId(id)).toBe(resolved);
  });

  it("gives the diagrams of the files, drawn once until a file changes", async () => {
    const { file, browser, plugin } = setup();
    const ctx = context();
    expect(await plugin.load.call(ctx, "./other")).toBeUndefined();
    const code = await plugin.load.call(ctx, `\0${DIAGRAMS_MODULE}`);
    expect(code?.startsWith("export default {")).toBe(true);
    expect(code).toContain('"graph TD":');
    expect(ctx.watched).toEqual([file]);
    await plugin.load.call(ctx, `\0${DIAGRAMS_MODULE}`);
    expect(browser.seen.drawn).toEqual(["graph TD", "graph TD"]);

    plugin.watchChange("/elsewhere.md");
    await plugin.load.call(ctx, `\0${DIAGRAMS_MODULE}`);
    expect(browser.seen.launched).toBe(1);
    write(file, "```mermaid\ngraph LR\n```");
    plugin.watchChange(file);
    expect(await plugin.load.call(ctx, `\0${DIAGRAMS_MODULE}`)).toContain('"graph LR":');
  });

  it.each([
    [
      "a build",
      BUILD,
      "import(/* @vite-ignore */ script)",
      asCode("/docs/assets/mermaid-9.9.9/mermaid.esm.min.js"),
    ],
    ["vite dev", { ...BUILD, command: "serve" }, 'import("mermaid")', ""],
  ] as const)("gives Mermaid and its settings in %s", async (_name, config, load, script) => {
    const { root, plugin } = setup();
    plugin.configResolved({ ...config, base: "/docs/" });
    const code = await plugin.load.call(context(), `\0${RUNTIME_MODULE}`);
    expect(code).toContain(load);
    expect(code).toContain(script);
    expect(code).toContain(`settings: ${asCode(DEFAULT_SETTINGS)}`);
    // A module that runs as it is.
    const file = join(root, `runtime-${config.command}.mjs`);
    write(file, code ?? "");
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the module the plugin wrote
    const loaded = (await import(pathToFileURL(file).href)) as {
      default: { settings: unknown; load: unknown };
    };
    expect(loaded.default.settings).toEqual(DEFAULT_SETTINGS);
    expect(typeof loaded.default.load).toBe("function");
  });

  it("writes no text into a module that could end a script or a line", async () => {
    const hostile = "</script><script>\u2028\u2029";
    const { plugin } = setup(`graph TD\n%% ${hostile}`, {
      ...DEFAULT_SETTINGS,
      fontFamily: hostile,
    });
    for (const id of [RUNTIME_MODULE, DIAGRAMS_MODULE]) {
      const code = (await plugin.load.call(context(), `\0${id}`)) ?? "";
      expect(code).not.toMatch(/<\/script|[\u2028\u2029]/);
      expect(code).toContain("\\u003C\\u002Fscript\\u003E");
    }
  });

  it("copies Mermaid's ES module build into the browser's assets of a build", async () => {
    const { plugin } = setup();
    plugin.configResolved(BUILD);
    const ctx = context("client");
    await plugin.generateBundle.call(ctx);
    expect(ctx.emitted.map((file) => file.fileName)).toEqual([
      "assets/mermaid-9.9.9/mermaid.esm.min.js",
      "assets/mermaid-9.9.9/chunks/mermaid.esm.min/chunk-a.js",
      "assets/mermaid-9.9.9/chunks/mermaid.esm.min/chunk-b.js",
    ]);
    expect(ctx.emitted[0]?.source).toBe(
      'import{a}from"./chunks/mermaid.esm.min/chunk-a.js";export default a;\n',
    );
    const unnamed = context();
    await plugin.generateBundle.call(unnamed);
    expect(unnamed.emitted).toHaveLength(3);
  });

  it.each([
    ["the server's build", BUILD, "ssr"],
    ["vite dev", { ...BUILD, command: "serve" }, "client"],
  ] as const)("copies nothing in %s", async (_name, config, environment) => {
    const { plugin } = setup();
    plugin.configResolved(config);
    const ctx = context(environment);
    await plugin.generateBundle.call(ctx);
    expect(ctx.emitted).toEqual([]);
  });
});
