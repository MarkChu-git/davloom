---
title: Files and code blocks
description: A file tree shows the layout of a project, and a code block can carry a title, line numbers, marked lines and a diff. Both are written as a fence, so the file still reads well on GitHub.
---

## File trees

A nested list in a `files` container is a tree. A name that ends in `/`, or that has items under
it, is a folder.

```md example
:::files
- apps/
  - api/
  - site/
- packages/
  - core/
- package.json
:::
```

A code block in the `files` language draws the same tree from the lines that the `tree` command
prints: each name sits under the nearest name above it that starts further left.

````md example
```files
davloom/
├── apps/
│   ├── api/
│   └── site/
├── packages/
│   └── core/
└── package.json
```
````

## Code blocks

The words after the language set what the block shows: `title="file.ts"`, `showLineNumbers`,
`{1,3-5}` for lines to mark, and `wrap`. A comment ending a line can mark it too:
`// [!code highlight]`, `// [!code ++]` and `// [!code --]` (the last two draw a diff).

````md example
```ts title="greeting.ts" showLineNumbers {2}
const name = "Davloom";
console.log(`Hello, ${name}`);
```
````

````md example
```ts title="greeting.ts"
const name = "Davloom"; // [!code --]
const name = "Loom"; // [!code ++]
```
````

A number after the notation marks that many lines: `// [!code highlight:3]` at the end of a line
marks it and the two lines after it. A comment that is a line of its own marks the lines after it
instead: a comment with nothing else in it disappears, and one with words of its own keeps them.
To show a notation as it is written, put a backslash after its bracket: `[\!code highlight]`.

````md example
```ts title="search.ts"
// cached when the site is built [!code highlight:2]
export const revalidate = false;
export const { staticGET: GET } = search(source);
```
````

Blocks that follow each other and each name a `tab` share one set of tabs.

````md example
```bash tab="macOS"
brew install rclone
```

```bash tab="Debian"
sudo apt install rclone
```
````

A fence of `npm` turns an npm command into the same command for pnpm, Yarn and Bun, and the tab a
reader picks stays picked.

````md example
```npm
npm install --save-dev vitest
```
````

A `package-install` fence needs only the names of the packages, as in Fumadocs.

````md example
```package-install
astro
```
````

`lineNumbers=4` numbers the lines from 4, for a part of a longer file, and `noCopy` leaves out the
button that copies the block.

````md example
```js title="astro.config.mjs" lineNumbers=4 noCopy
export default defineConfig({
  site: "https://example.com",
});
```
````

`tab-group="name"` on the first block of a set of tabs shares the reader's choice with every set of
tabs of that name, such as the `shell` tabs of [the writing guide](/docs/writing#tabs).

````md example
```bash tab="macOS" tab-group="shell"
open -a Terminal
```

```powershell tab="Windows"
Start-Process powershell
```
````
