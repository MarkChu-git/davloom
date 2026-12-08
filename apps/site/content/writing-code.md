# Files and code blocks

A file tree shows the layout of a project, and a code block can carry a title, line numbers, marked lines and a diff. Both are written as a fence, so the file still reads well on GitHub.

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
