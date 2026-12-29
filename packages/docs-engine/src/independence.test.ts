import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import manifest from "../package.json";

const SRC = fileURLToPath(new URL(".", import.meta.url));

const filesIn = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    return entry.isDirectory() ? filesIn(path) : [path];
  });

const SOURCES = filesIn(SRC).filter((file) => /\.(?:ts|tsx|css)$/.test(file));
// A test, or a helper that only tests import.
const IS_TEST = /\.(?:test|testing)\.tsx?$/;

/** Every module a file names: static and dynamic imports, re-exports and CSS `@import`s. */
const specifiersOf = (file: string): string[] => {
  const text = readFileSync(file, "utf8");
  const found = [
    ...text.matchAll(/\b(?:from|import)\s*\(?\s*["']([^"']+)["']/g),
    ...text.matchAll(/@import\s+["']([^"']+)["']/g),
  ];
  return found.flatMap((match) => (match[1] === undefined ? [] : [match[1]]));
};

const packageOf = (specifier: string): string => {
  const [first = "", second = ""] = specifier.split("/");
  return first.startsWith("@") ? `${first}/${second}` : first;
};

// The engine becomes a package of its own, so it must not reach into the site that hosts it today.
describe("the engine's independence from the site", () => {
  it("finds sources to check", () => {
    expect(SOURCES.length).toBeGreaterThan(20);
  });

  it("imports nothing from apps/site or @davloom/site", () => {
    for (const file of SOURCES) {
      for (const specifier of specifiersOf(file)) {
        expect(specifier, relative(SRC, file)).not.toMatch(/apps\/site|@davloom\/site/);
      }
    }
  });

  it("imports no relative path that leaves the package", () => {
    const root = resolve(SRC, "..");
    for (const file of SOURCES) {
      for (const specifier of specifiersOf(file).filter((name) => name.startsWith("."))) {
        const target = resolve(dirname(file), specifier);
        expect(
          relative(root, target).startsWith(".."),
          `${relative(SRC, file)}: ${specifier}`,
        ).toBe(false);
      }
    }
  });

  // Its own name is still `@davloom/docs-engine`; a class, key or id must not say whose site it was.
  it("names Davloom nowhere but in its own name", () => {
    const files = SOURCES.map((file) => relative(SRC, file));
    const checked = files.filter((file) => !IS_TEST.test(file) && !/fixtures/.test(file));
    expect(checked.length).toBeGreaterThan(20);
    for (const file of checked) {
      const text = readFileSync(join(SRC, file), "utf8");
      expect(text.replace(/@davloom\/docs-engine(?![\w.:-])/g, ""), file).not.toMatch(/davloom/i);
    }
  });

  it("imports no other package of the repository, and only packages it declares", () => {
    const declared = new Set([
      ...Object.keys(manifest.dependencies),
      ...Object.keys(manifest.devDependencies),
    ]);
    for (const file of SOURCES.filter((name) => !IS_TEST.test(name))) {
      for (const specifier of specifiersOf(file).filter(
        (name) => !name.startsWith(".") && !name.startsWith("node:"),
      )) {
        expect(specifier, relative(SRC, file)).not.toMatch(/^@davloom\//);
        expect(declared.has(packageOf(specifier)), `${relative(SRC, file)}: ${specifier}`).toBe(
          true,
        );
      }
    }
  });
});
