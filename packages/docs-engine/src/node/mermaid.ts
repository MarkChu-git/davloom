import { createHash } from "node:crypto";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { basename, dirname, extname, join, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";
import { mermaidSources } from "../mermaid/collect";
import { DEFAULT_SETTINGS, mermaidConfig, type MermaidSettings } from "../mermaid/config";
import { mergeSchemes } from "../mermaid/merge";
import { sanitizeSvg } from "../mermaid/sanitize";
import { diagramKey } from "../mermaid/source";
import { pageSourceFromDisk } from "./source";

// Draws the Mermaid diagrams of a site when it is built: the official `mermaid` package in a
// headless Chromium that Playwright starts, each diagram in the light and the dark palette, cleaned
// and made one SVG that the prerendered page holds. A diagram drawn once is kept in a cache under
// its text, Mermaid's version and the settings, and is not drawn again.

/** Raised when the build must draw every diagram (`required`) and could not. */
export class MermaidBuildError extends Error {
  override readonly name = "MermaidBuildError";
}

/** The part of a Playwright page the renderer uses. */
export interface RenderPage {
  route(
    url: string,
    handler: (route: {
      request(): { url(): string };
      fulfill(response: {
        status?: number;
        contentType?: string;
        body: string | Buffer;
      }): Promise<void>;
    }) => Promise<void>,
  ): Promise<void>;
  goto(url: string): Promise<unknown>;
  addScriptTag(options: { path: string }): Promise<unknown>;
  evaluate(expression: string): Promise<unknown>;
}

/** The part of a Playwright browser the renderer uses. */
export interface RenderBrowser {
  newPage(): Promise<RenderPage>;
  close(): Promise<void>;
}

export interface MermaidRenderOptions {
  /** The host's directory, from which `mermaid` and `playwright-core` are resolved. */
  readonly root: string;
  /** The texts of the diagrams to draw. */
  readonly sources: readonly string[];
  /** The colors and the font. They must be the ones the host's runtime draws with in the browser. */
  readonly settings?: MermaidSettings;
  /**
   * Stylesheets loaded in the page the diagrams are drawn in, by absolute path: the `@font-face`
   * rules of the page's font, so the text is measured in the font the reader sees. The files they
   * point to with `url()` are read from beside them.
   */
  readonly stylesheets?: readonly string[];
  /** Where drawn diagrams are kept; by default `node_modules/.cache/docs-engine-mermaid` of `root`. */
  readonly cacheDir?: string;
  /** A Chromium to start instead of the one Playwright installed. */
  readonly executablePath?: string;
  /** Fail when a diagram cannot be drawn, instead of leaving it to the reader's browser. */
  readonly required?: boolean;
  /** Where the renderer says what it did; by default `console.warn`. */
  readonly log?: (message: string) => void;
  /** Starts the browser; by default Playwright's Chromium, from `root`. */
  readonly launch?: () => Promise<RenderBrowser>;
}

/** Changes when what the renderer writes changes, so every cached diagram is drawn again. */
export const RENDERER_VERSION = "3";

/** The address the page the diagrams are drawn in has; it never leaves the browser. */
const ORIGIN = "https://docs-engine-mermaid.invalid";

const CONTENT_TYPES: Readonly<Record<string, string>> = {
  ".css": "text/css",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
};

/**
 * What runs in a freshly loaded page for one drawing: waits for the fonts its text needs, draws the
 * diagram in one configuration and gives back the SVG as XML, read in an inert document. Some
 * diagrams call Math.random (a gitGraph names its commits with it), so the page's random numbers
 * are a sequence seeded from the diagram's key (mulberry32): both drawings, and every build, get
 * the same. A string, so that it reaches the browser as written.
 */
export const BROWSER_DRAW = `async ({ source, id, config, fontFamily }) => {
  let seed = 0;
  for (const ch of id) seed = (Math.imul(seed, 31) + ch.charCodeAt(0)) >>> 0;
  Math.random = () => {
    seed = (seed + 0x6d2b79f5) >>> 0;
    let t = seed;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  try { await document.fonts.load("14px " + fontFamily, source); } catch {}
  await document.fonts.ready;
  window.mermaid.initialize(config);
  const { svg } = await window.mermaid.render(id, source);
  const root = new DOMParser().parseFromString(svg, "text/html").body.firstElementChild;
  if (root === null) throw new Error("Mermaid drew nothing");
  return new XMLSerializer().serializeToString(root);
}`;

/** Where Mermaid is installed for a host, and its version, read from its `package.json`. */
export const mermaidPackage = async (
  require: ReturnType<typeof createRequire>,
): Promise<{ dist: string; version: string }> => {
  const manifest = require.resolve("mermaid/package.json");
  const parsed: unknown = JSON.parse(await readFile(manifest, "utf8"));
  const version =
    typeof parsed === "object" && parsed !== null && "version" in parsed
      ? parsed.version
      : undefined;
  if (typeof version !== "string") throw new Error(`${manifest} names no version`);
  return { dist: join(dirname(manifest), "dist"), version };
};

/** The SVG the page gave back, or an error when it gave anything else. */
export const asDrawing = (value: unknown): string => {
  if (typeof value === "string" && value !== "") return value;
  throw new Error("The page gave back no drawing");
};

const sha256 = (text: string): string => createHash("sha256").update(text).digest("hex");

const CODE_ESCAPES: Readonly<Record<string, string>> = {
  "<": "\\u003C",
  ">": "\\u003E",
  "/": "\\u002F",
  "\u2028": "\\u2028",
  "\u2029": "\\u2029",
};

/**
 * A value as JavaScript source. JSON alone is not enough inside a script: `</script>` would end an
 * inline script, and U+2028 and U+2029 are line ends to older parsers.
 */
const asCode = (value: unknown): string =>
  JSON.stringify(value).replace(/[<>/\u2028\u2029]/g, (character) => CODE_ESCAPES[character]!);

/** Whether a path is inside one of the directories. */
const isInside = (path: string, directories: readonly string[]): boolean =>
  directories.some((directory) => path.startsWith(directory + sep));

/** The page the diagrams are drawn in, which serves the host's stylesheets and their fonts. */
const openPage = async (
  browser: RenderBrowser,
  stylesheets: readonly string[],
): Promise<RenderPage> => {
  const page = await browser.newPage();
  const allowed = stylesheets.map((sheet) => dirname(sheet));
  const links = stylesheets
    .map((sheet) => `<link rel="stylesheet" href="/fs${pathToFileURL(sheet).pathname}">`)
    .join("");
  await page.route(`${ORIGIN}/**`, async (route) => {
    const { pathname } = new URL(route.request().url());
    if (pathname === "/") {
      await route.fulfill({
        contentType: "text/html",
        body: `<!doctype html><html><head>${links}</head><body></body></html>`,
      });
      return;
    }
    try {
      const file = resolve(decodeURIComponent(pathname.slice(3)));
      const type = CONTENT_TYPES[extname(file)];
      if (!pathname.startsWith("/fs/") || type === undefined || !isInside(file, allowed)) {
        throw new Error("Not a file beside a stylesheet");
      }
      await route.fulfill({ contentType: type, body: await readFile(file) });
    } catch {
      await route.fulfill({ status: 404, body: "" });
    }
  });
  return page;
};

/**
 * Loads the page again, with Mermaid new in it. Mermaid numbers the ids of some diagrams (the
 * actors of a sequence, the classes of a class diagram) with counters that keep counting from one
 * drawing to the next, so each drawing starts in a page of its own: the light and the dark drawing
 * then have the same ids, and a diagram is drawn the same whichever was drawn before it.
 */
const loadMermaid = async (page: RenderPage, mermaidScript: string): Promise<void> => {
  await page.goto(`${ORIGIN}/`);
  await page.addScriptTag({ path: mermaidScript });
};

/** Playwright's Chromium, resolved from the host's directory. */
const playwrightChromium =
  (require: ReturnType<typeof createRequire>, executablePath: string | undefined) =>
  async (): Promise<RenderBrowser> => {
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- Playwright's own API, of which this is a part
    const playwright = (await import(pathToFileURL(require.resolve("playwright-core")).href)) as {
      chromium: { launch(options: { executablePath?: string }): Promise<RenderBrowser> };
    };
    return playwright.chromium.launch(executablePath === undefined ? {} : { executablePath });
  };

const messageOf = (error: unknown): string =>
  error instanceof Error ? (error.message.split("\n")[0] ?? "") : String(error);

/**
 * Draws the diagrams and returns the SVG of each that could be drawn, by its text. One that could
 * not is left out, and the page draws it in the reader's browser, unless `required` is set; so is
 * every diagram when Mermaid or a browser cannot be found.
 */
export const renderMermaid = async (
  options: MermaidRenderOptions,
): Promise<Record<string, string>> => {
  const {
    root,
    settings = DEFAULT_SETTINGS,
    stylesheets = [],
    required = false,
    log = (message: string) => console.warn(message),
  } = options;
  const sources = [...new Set(options.sources)];
  const result: Record<string, string> = {};
  if (sources.length === 0) return result;
  const give = (message: string): void => {
    if (required) throw new MermaidBuildError(message);
    log(`${message} The page draws it in the reader's browser instead.`);
  };

  const require = createRequire(join(resolve(root), "package.json"));
  let mermaidScript: string;
  let mermaidVersion: string;
  try {
    const { dist, version } = await mermaidPackage(require);
    mermaidVersion = version;
    mermaidScript = join(dist, "mermaid.min.js");
  } catch {
    give(`Mermaid is not installed in ${root}, so ${sources.length} diagram(s) were not drawn.`);
    return result;
  }

  const cacheDir = options.cacheDir ?? join(root, "node_modules", ".cache", "docs-engine-mermaid");
  const fonts = await Promise.all(stylesheets.map((sheet) => readFile(sheet, "utf8")));
  const salt = JSON.stringify([RENDERER_VERSION, mermaidVersion, settings, fonts.map(sha256)]);
  const fileOf = (source: string): string => join(cacheDir, `${sha256(`${salt}\n${source}`)}.svg`);

  const missing: string[] = [];
  for (const source of sources) {
    try {
      result[source] = await readFile(fileOf(source), "utf8");
    } catch {
      missing.push(source);
    }
  }
  if (missing.length === 0) return result;

  let browser: RenderBrowser;
  try {
    browser = await (options.launch ?? playwrightChromium(require, options.executablePath))();
  } catch (error) {
    give(`No browser could be started to draw ${missing.length} diagram(s): ${messageOf(error)}.`);
    return result;
  }
  try {
    const page = await openPage(browser, stylesheets);
    await mkdir(cacheDir, { recursive: true });
    const drawIn = async (source: string, mode: "light" | "dark"): Promise<string> => {
      await loadMermaid(page, mermaidScript);
      const id = diagramKey(source);
      const args = {
        source,
        id,
        config: mermaidConfig(settings, mode, id),
        fontFamily: settings.fontFamily,
      };
      return sanitizeSvg(asDrawing(await page.evaluate(`(${BROWSER_DRAW})(${asCode(args)})`)));
    };
    for (const source of missing) {
      let svg: string;
      try {
        svg = mergeSchemes(await drawIn(source, "light"), await drawIn(source, "dark"));
      } catch (error) {
        give(
          `The Mermaid diagram that starts "${source.split("\n")[0]}" was not drawn: ${messageOf(error)}.`,
        );
        continue;
      }
      result[source] = svg;
      await writeFile(fileOf(source), svg);
    }
  } finally {
    await browser.close();
  }
  return result;
};

/** The package `vite dev` loads Mermaid from: the host's, which the engine does not depend on. */
const MERMAID_PACKAGE = "mermaid";

/** The id a host imports the diagrams the build drew by. */
export const DIAGRAMS_MODULE = "virtual:docs-engine/mermaid-diagrams";

/** The id a host imports Mermaid and its settings by, for a diagram the build did not draw. */
export const RUNTIME_MODULE = "virtual:docs-engine/mermaid-runtime";

/** The files of Mermaid's own ES module build, by their path below `dist`. */
export const mermaidFiles = async (distDir: string): Promise<string[]> => {
  const chunks = await readdir(join(distDir, "chunks", "mermaid.esm.min"));
  return [
    "mermaid.esm.min.mjs",
    ...chunks
      .filter((name) => name.endsWith(".mjs"))
      .toSorted()
      .map((name) => `chunks/mermaid.esm.min/${name}`),
  ];
};

/**
 * A file of Mermaid's ES module build as a site serves it: `.mjs` in the names of the build's own
 * files becomes `.js`, which every static host serves as JavaScript, and the source map comment
 * goes, since the maps are not copied. One pass over the text.
 */
export const asServedScript = (code: string, names: ReadonlySet<string>): string => {
  const parts = code.split(".mjs");
  let out = parts[0] ?? "";
  for (let index = 1; index < parts.length; index++) {
    const before = parts[index - 1] ?? "";
    let start = before.length;
    while (start > 0 && /[\w.-]/.test(before[start - 1] ?? "")) start--;
    out += names.has(before.slice(start)) ? ".js" : ".mjs";
    out += parts[index];
  }
  const map = out.lastIndexOf("\n//# sourceMappingURL=");
  return map === -1 ? out : out.slice(0, map + 1);
};

export interface DocsMermaidOptions extends Omit<MermaidRenderOptions, "sources"> {
  /** The Markdown files whose diagrams are drawn, by absolute path. */
  readonly files: readonly string[];
  /**
   * The one folder includes read from, as `docsMdx` takes it: given, each file's includes are taken
   * in first, so a diagram in an included file is drawn too.
   */
  readonly includeRoot?: string;
}

/** The part of a Vite plugin's context the plugin uses. */
interface PluginContext {
  addWatchFile(id: string): void;
  emitFile(file: { type: "asset"; fileName: string; source: string }): string;
  readonly environment?: { readonly name: string };
}

/** The part of Vite's resolved configuration the plugin reads. */
interface ResolvedConfig {
  readonly command: "build" | "serve";
  readonly base: string;
  readonly build: { readonly assetsDir: string };
}

/**
 * A Vite plugin that draws the Mermaid diagrams of the Markdown files when the site is built, and
 * gives them to the pages as the module `virtual:docs-engine/mermaid-diagrams` (a default export,
 * the SVG of each diagram by its text), and Mermaid with the same settings as
 * `virtual:docs-engine/mermaid-runtime` (`{ load, settings }`) for a diagram the build did not
 * draw. A page imports both with `import()`, so a page without a diagram loads neither. See
 * `DocsMermaid` of `@davloom/docs-engine/mermaid`.
 *
 * A build copies Mermaid's own ES module build into the site's assets, and the runtime loads it
 * from there: the bundler never sees Mermaid, so its chunks, and the shared helpers they would
 * pull into the first script of every page, stay out of the site's own. `vite dev` bundles it.
 */
export const docsMermaid = (options: DocsMermaidOptions) => {
  let drawn: Promise<Record<string, string>> | undefined;
  let config: ResolvedConfig = { command: "serve", base: "/", build: { assetsDir: "assets" } };
  const settings = options.settings ?? DEFAULT_SETTINGS;
  const require = createRequire(join(resolve(options.root), "package.json"));
  const mermaidDist = async (): Promise<{ dir: string; version: string }> => {
    const { dist, version } = await mermaidPackage(require);
    return { dir: dist, version };
  };
  const servedDir = (version: string): string => `${config.build.assetsDir}/mermaid-${version}`;
  const draw = async (): Promise<Record<string, string>> => {
    const texts = await Promise.all(
      options.files.map(async (file) => {
        const text = await readFile(file, "utf8");
        const root = options.includeRoot;
        return root === undefined ? text : pageSourceFromDisk(text, file, root);
      }),
    );
    return renderMermaid({ ...options, settings, sources: texts.flatMap(mermaidSources) });
  };
  return {
    name: "docs-engine-mermaid",
    configResolved(resolved: ResolvedConfig): void {
      config = resolved;
    },
    resolveId(id: string): string | undefined {
      return id === DIAGRAMS_MODULE || id === RUNTIME_MODULE ? `\0${id}` : undefined;
    },
    async load(this: PluginContext, id: string): Promise<string | undefined> {
      if (id === `\0${RUNTIME_MODULE}`) {
        // The address is a variable, so the bundler leaves the import as it is, with no helper.
        const script = `${config.base}${servedDir((await mermaidDist()).version)}/mermaid.esm.min.js`;
        const load =
          config.command === "build"
            ? `const script = ${asCode(script)};\nconst load = () => import(/* @vite-ignore */ script).then((module) => module.default);`
            : `const load = () => import(${asCode(MERMAID_PACKAGE)}).then((module) => module.default);`;
        return `${load}\nexport default { load, settings: ${asCode(settings)} };`;
      }
      if (id !== `\0${DIAGRAMS_MODULE}`) return undefined;
      for (const file of options.files) this.addWatchFile(file);
      drawn ??= draw();
      return `export default ${asCode(await drawn)};`;
    },
    async generateBundle(this: PluginContext): Promise<void> {
      // The browser's files only: a server build has no use for them.
      if (config.command !== "build" || (this.environment?.name ?? "client") !== "client") return;
      const { dir, version } = await mermaidDist();
      const files = await mermaidFiles(dir);
      const names = new Set(files.map((file) => basename(file, ".mjs")));
      for (const file of files) {
        this.emitFile({
          type: "asset",
          fileName: `${servedDir(version)}/${file.slice(0, -4)}.js`,
          source: asServedScript(await readFile(join(dir, file), "utf8"), names),
        });
      }
    },
    watchChange(id: string): void {
      if (options.files.includes(id)) drawn = undefined;
    },
  };
};
