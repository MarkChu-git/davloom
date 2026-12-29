// Builds the engine as an npm package in `dist/`: compiled JavaScript, one stylesheet, the type
// declarations and a manifest whose exports are these. A host of the package needs no StyleX.
import { cp, readFile, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import stylex from "@stylexjs/unplugin/vite";
import { build } from "vite";
import manifest from "../package.json";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const OUT = resolve(ROOT, "dist");
const isSource = (file: string): boolean => /(?<!\.d)\.tsx?$/.test(file);

await rm(OUT, { recursive: true, force: true });
await build({
  root: ROOT,
  configFile: false,
  logLevel: "warn",
  plugins: [
    stylex({ useCSSLayers: true, debug: false, unstable_moduleResolution: { type: "commonJS" } }),
  ],
  build: {
    outDir: OUT,
    minify: false,
    target: "es2023",
    lib: {
      entry: Object.values(manifest.exports)
        .filter(isSource)
        .map((file) => join(ROOT, file)),
      formats: ["es"],
    },
    rolldownOptions: {
      // The host's bundler finds the packages, and gives the formula styles their address.
      external: (id) => /^[^./\0]/.test(id) || id.endsWith(".css?url"),
      output: {
        preserveModules: true,
        preserveModulesRoot: join(ROOT, "src"),
        entryFileNames: "[name].js",
      },
    },
  },
});

// The sheet of the blocks and of the headings' links, in one file, after Astryx's own layers.
const sheets = ["dist/assets/stylex.css", "src/styles/heading-anchor.css"];
const css = await Promise.all(sheets.map((file) => readFile(join(ROOT, file), "utf8")));
await writeFile(join(OUT, "styles.css"), css.join("\n"));
await rm(join(OUT, "assets"), { recursive: true });
await cp(join(ROOT, "src/styles/math.css"), join(OUT, "styles/math.css"));
await cp(join(ROOT, "src/mermaid/modules.d.ts"), join(OUT, "mermaid/modules.d.ts"));

const tsc = Bun.spawnSync(
  [process.execPath, "--bun", "run", "tsc", "-p", "tsconfig.build.json", "--outDir", OUT],
  { cwd: ROOT, stdout: "inherit", stderr: "inherit" },
);
if (tsc.exitCode !== 0) throw new Error("The type declarations could not be written.");

const { private: _private, scripts: _scripts, devDependencies: _dev, ...published } = manifest;
const builtAs = (file: string) => {
  const path = file.replace("./src/", "./");
  if (!isSource(file)) return path;
  const base = path.replace(/\.tsx?$/, "");
  return { types: `${base}.d.ts`, default: `${base}.js` };
};
const entries = Object.entries(manifest.exports)
  .filter(([name]) => name !== "./heading-anchor.css")
  .map(([name, file]) => [name, builtAs(file)]);
await writeFile(
  join(OUT, "package.json"),
  `${JSON.stringify({ ...published, exports: { ...Object.fromEntries(entries), "./styles.css": "./styles.css" } }, null, 2)}\n`,
);
for (const file of ["LICENSE", "README.md", "THIRD_PARTY.md"]) {
  await cp(join(ROOT, file), join(OUT, file));
}
