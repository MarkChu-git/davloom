# Code, diagrams and formulas

## Code blocks

Name the language after the fence. After it, `title` names the file, `showLineNumbers` numbers the
lines, `{2}` or `{1,3-5}` marks some of them, and `wrap` breaks long ones.

````md example
```ts title="hello.ts" showLineNumbers {2}
export const hello = (name: string) =>
  `Hello, ${name}`;
```
````

A comment at the end of a line shows what changed, and does not appear in the page or in what a
reader copies:

````md example
```ts
const port = 3000; // [!code --]
const port = 8080; // [!code ++]
```
````

## One command for each package manager

An `npm` fence shows the command for npm, pnpm, Yarn and Bun:

````md example
```npm
npm install --save-dev vite
```
````

Blocks that follow each other become tabs when each names a `tab`:

````md example
```bash tab="macOS"
brew install git
```

```bash tab="Debian"
sudo apt install git
```
````

## Files

```md example
:::files
- src/
  - main.ts
- package.json
:::
```

## Diagrams

A `dot` fence is a graph in the language of [Graphviz](https://graphviz.org/doc/info/lang.html). It is
drawn when the site is built and follows the light and the dark appearance.

````md example
```dot
digraph {
  rankdir=LR
  reader [label="Reader", shape=ellipse]
  site [label="Site", color=accent]
  files [label="Files", shape=cylinder]
  reader -> site -> files
}
```
````

Diagrams of [Mermaid](https://mermaid.js.org) need a package more. The README of the engine says how
to add it.

## Formulas

Write a formula in LaTeX between dollar signs, or between two on lines of their own. The styles of
formulas load only on a page that has one.

```md example
The area of a circle is $\pi r^2$.

$$
\sum_{k=1}^{n} k = \frac{n(n+1)}{2}
$$
```
