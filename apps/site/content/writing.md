# Writing the docs

Every page of this site is a Markdown file. Besides plain Markdown (with GitHub's tables, task
lists and strikethrough), a page can hold the blocks below. Each is written so that the file still
reads well on GitHub: a fence, a GitHub alert or a `:::` container, which GitHub shows as plain
lines.

## Callouts

Write a GitHub alert, which GitHub draws too, or a container with the kind as its name. The kinds
are `note`, `info`, `tip`, `important`, `warning`, `danger` and `success`, and `title` replaces the
heading of the box.

```md
> [!TIP]
> A GitHub alert becomes a callout here.

:::warning{title="Before you delete"}
A container takes **Markdown** inside it.
:::
```

> [!TIP]
> A GitHub alert becomes a callout here.

:::warning{title="Before you delete"}
A container takes **Markdown** inside it.
:::

## Cards

A list of links in a `cards` container becomes a grid of cards. The text after the link, after a
dash, is the line under the title.

```md
:::cards
- [Quickstart](quickstart.md) — Deploy Davloom and sign in.
- [Connect a client](connect.md) — Mount it in Finder, Explorer or rclone.
:::
```

:::cards
- [Quickstart](quickstart.md) — Deploy Davloom and sign in.
- [Connect a client](connect.md) — Mount it in Finder, Explorer or rclone.
:::

## Tabs

Put a `tab` container for each tab inside a `tabs` container. A reader's choice is kept: tabs with
the same `group`, or the same titles when there is none, open on it from then on, on this page and
on the next.

```md
:::tabs{group=shell}
:::tab{title="macOS"}
Open **Terminal**.
:::

:::tab{title="Windows"}
Open **PowerShell**.
:::

:::
```

:::tabs{group=shell}
:::tab{title="macOS"}
Open **Terminal**.
:::

:::tab{title="Windows"}
Open **PowerShell**.
:::

:::

## Steps

Each `###` heading in a `steps` container is a step, numbered and joined to the next by a line.

```md
:::steps
### Install

Run the installer.

### Sign in

Open the Dashboard.
:::
```

:::steps
### Install

Run the installer.

### Sign in

Open the Dashboard.
:::

## Accordions

An `accordions` container holds `accordion` containers, which open and close. Add `open` to start
one open, and `type=single` on the group to keep one open at a time.

```md
:::accordions
:::accordion{title="Is it free?" open}
Yes, on the Workers Free plan.
:::

:::accordion{title="Does it need Node?"}
No. It runs on Bun and on workerd.
:::

:::
```

:::accordions
:::accordion{title="Is it free?" open}
Yes, on the Workers Free plan.
:::

:::accordion{title="Does it need Node?"}
No. It runs on Bun and on workerd.
:::

:::

## File trees

A nested list in a `files` container is a tree. A name that ends in `/`, or that has items under
it, is a folder.

```md
:::files
- apps/
  - api/
  - site/
- packages/
  - core/
- package.json
:::
```

:::files
- apps/
  - api/
  - site/
- packages/
  - core/
- package.json
:::

## Code blocks

The words after the language set what the block shows: `title="file.ts"`, `showLineNumbers`,
`{1,3-5}` for lines to mark, and `wrap`. A comment ending a line can mark it too:
`// [!code highlight]`, `// [!code ++]` and `// [!code --]` (the last two draw a diff).

```ts title="greeting.ts" showLineNumbers {2}
const name = "Davloom";
console.log(`Hello, ${name}`);
```

```ts title="greeting.ts"
const name = "Davloom"; // [!code --]
const name = "Loom"; // [!code ++]
```

Blocks that follow each other and each name a `tab` share one set of tabs.

````md
```bash tab="macOS"
brew install rclone
```

```bash tab="Debian"
sudo apt install rclone
```
````

```bash tab="macOS"
brew install rclone
```

```bash tab="Debian"
sudo apt install rclone
```

A fence of `npm` turns an npm command into the same command for pnpm, Yarn and Bun, and the tab a
reader picks stays picked.

````md
```npm
npm install --save-dev vitest
```
````

```npm
npm install --save-dev vitest
```

## Diagrams

A `dot` fence holds a graph in Graphviz's DOT language, drawn as SVG when the page is built, so it
is in the page's HTML, follows the light and dark colors and needs no script. It takes
`rankdir`, clusters (`subgraph cluster_…`), the shapes `box`, `ellipse`, `diamond`, `cylinder` and
`plaintext`, dashed lines, edge labels, the colors `accent`, `success`, `warning`, `danger` and
`muted`, and `URL` to make a node a link.

````md
```dot
digraph {
  rankdir=LR
  client [label="Client", shape=ellipse]
  subgraph cluster_server {
    label="Davloom"
    api [label="API", color=accent]
    store [label="Storage", shape=cylinder]
  }
  client -> api [label="WebDAV"]
  api -> store
}
```
````

```dot
digraph {
  rankdir=LR
  client [label="Client", shape=ellipse]
  subgraph cluster_server {
    label="Davloom"
    api [label="API", color=accent]
    store [label="Storage", shape=cylinder]
  }
  client -> api [label="WebDAV"]
  api -> store
}
```

## Math

Text between dollar signs is a formula in LaTeX syntax, drawn by the browser as MathML. Two dollar
signs on lines of their own make a block.

```md
Euler's identity is $e^{i\pi} + 1 = 0$.

$$
\int_0^\infty e^{-x^2}\,dx = \frac{\sqrt{\pi}}{2}
$$
```

Euler's identity is $e^{i\pi} + 1 = 0$.

$$
\int_0^\infty e^{-x^2}\,dx = \frac{\sqrt{\pi}}{2}
$$

## Table of contents

A `toc` container lists the headings of the page, as the box that opens and closes.

```md
:::toc
:::
```
