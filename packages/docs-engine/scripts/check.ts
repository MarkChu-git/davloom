// Installs the built package in a copy of `examples/docs-site` outside the repository, builds that
// site as a stranger would, with no StyleX and nothing else of this repository, and reads its pages.
// `--keep=<directory>`, a new or an empty one, leaves the site there with the packed engine in
// `docs-engine.tgz` and every other package installed from npm, so it needs this repository no more.
import { cp, mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import example from "../../../examples/docs-site/package.json";
import manifest from "../package.json";

const REPOSITORY = fileURLToPath(new URL("../../..", import.meta.url));
/** Where the repository has the packages it installed, the engine's own first. */
const INSTALLED = ["packages/docs-engine", "apps/site", "packages/ui", "."].map((path) =>
  join(REPOSITORY, path, "node_modules"),
);
/** The packed engine, in the site. */
const ARCHIVE = "docs-engine.tgz";
/** What a page of the example must hold, by its file in `dist/client`. */
const PAGES: Record<string, readonly string[]> = {
  "index.html": ["Read the documentation"],
  "docs.html": ["Introduction", 'href="/docs/writing"', "List the pets"],
  "docs/start.html": ["Start a site", 'href="/docs/pages"'],
  "docs/writing.html": ["Before you delete an account", 'role="tab"'],
  "docs/code.html": ["hello.ts", "pnpm", "<svg", 'class="katex"'],
  "docs/writing.md": ["# Blocks of a page"],
  "api/add-pet.html": ["Add a pet", "https://pets.example/v1/pets", "What it is called."],
  "llms.txt": ["Blocks of a page"],
  "sitemap.xml": ["https://docs.example/api/list-pets"],
};

interface Package {
  readonly version: string;
  readonly bin?: string | Record<string, string>;
}

const run = (cwd: string, command: string, ...args: string[]): void => {
  const { exitCode } = Bun.spawnSync([command, ...args], {
    cwd,
    stdout: "inherit",
    stderr: "inherit",
  });
  if (exitCode !== 0) throw new Error(`${[command, ...args].join(" ")} failed in ${cwd}.`);
};

/** Puts what the repository installed of a package in the site, at the version the site asks for. */
const linkOne = async (site: string, name: string, version: string): Promise<void> => {
  const versions: string[] = [];
  for (const place of INSTALLED) {
    const file = Bun.file(join(place, name, "package.json"));
    if (!(await file.exists())) continue;
    const found: Package = await file.json();
    versions.push(found.version);
    if (found.version !== version) continue;
    const target = join(site, "node_modules", name);
    await mkdir(dirname(target), { recursive: true });
    await symlink(join(place, name), target);
    const commands = typeof found.bin === "object" ? found.bin : {};
    for (const [command, path] of Object.entries(commands)) {
      await symlink(join(place, name, path), join(site, "node_modules/.bin", command));
    }
    return;
  }
  throw new Error(
    `The example needs ${name} ${version}, and the repository has ${versions.join(", ") || "none"}. Give examples/docs-site/package.json the version of the repository.`,
  );
};

/** Unpacks the engine in the site beside the repository's own packages, which needs no network. */
const linkPackages = async (site: string): Promise<void> => {
  const engine = join(site, "node_modules", manifest.name);
  await mkdir(engine, { recursive: true });
  await mkdir(join(site, "node_modules/.bin"), { recursive: true });
  run(site, "tar", "xzf", ARCHIVE, "--strip-components=1", "-C", engine);
  const wanted = { ...manifest.dependencies, ...example.dependencies, ...example.devDependencies };
  for (const [name, version] of Object.entries(wanted)) {
    if (name !== manifest.name) await linkOne(site, name, version);
  }
};

/** Installs the site's packages as its owner would, the engine from the archive beside them. */
const installPackages = async (site: string): Promise<void> => {
  const dependencies = { ...example.dependencies, [manifest.name]: `file:${ARCHIVE}` };
  await writeFile(
    join(site, "package.json"),
    `${JSON.stringify({ ...example, dependencies }, null, 2)}\n`,
  );
  run(site, process.execPath, "install");
};

const { keep } = parseArgs({ options: { keep: { type: "string" } } }).values;
const site = keep === undefined ? await mkdtemp(join(tmpdir(), "docs-engine-")) : resolve(keep);
await mkdir(site, { recursive: true });
if ((await readdir(site)).length > 0) {
  throw new Error(`${site} is not empty. Name a new directory, so that nothing in it is lost.`);
}
try {
  await cp(join(REPOSITORY, "examples/docs-site"), site, {
    recursive: true,
    filter: (path) => !/\/(?:node_modules|dist|\.tanstack)$/.test(path),
  });
  // Packed and unpacked, so that a file the package leaves out is missing here too.
  const dist = join(REPOSITORY, "packages/docs-engine/dist");
  run(dist, process.execPath, "pm", "pack", "--quiet", "--filename", join(site, ARCHIVE));
  await (keep === undefined ? linkPackages : installPackages)(site);
  run(site, process.execPath, "--bun", "run", "build");
  run(site, process.execPath, "--bun", "run", "typecheck");

  for (const [file, texts] of Object.entries(PAGES)) {
    const page = await readFile(join(site, "dist/client", file), "utf8");
    const missing = texts.filter((text) => !page.includes(text));
    if (missing.length > 0) throw new Error(`${file} lacks ${missing.join(" and ")}.`);
    if (page.includes("[object ")) throw new Error(`${file} shows an object in place of a text.`);
  }
  console.log(
    `The example site was built from the package: ${Object.keys(PAGES).length} files read.`,
  );
} finally {
  if (keep === undefined) await rm(site, { recursive: true, force: true });
}
