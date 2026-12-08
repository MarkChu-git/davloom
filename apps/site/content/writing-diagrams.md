# Diagrams and math

Diagrams and formulas are drawn when the page is built, so they are in the page's HTML. This page also shows the table of contents block.

## Diagrams

A `dot` fence holds a graph in Graphviz's DOT language, drawn as SVG when the page is built, so it
is in the page's HTML, follows the light and dark colors and needs no script. It takes
`rankdir`, clusters (`subgraph cluster_…`), the shapes `box`, `ellipse`, `diamond`, `cylinder` and
`plaintext`, dashed lines, edge labels, the colors `accent`, `success`, `warning`, `danger` and
`muted`, and `URL` to make a node a link.

````md example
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

## Math

Text between dollar signs is a formula in LaTeX syntax, set by [KaTeX](https://katex.org), as in
Fumadocs. Two dollar signs on lines of their own make a block, and so does a `math` fence. KaTeX's
styles and fonts load only on a page that has a formula.

````md example
Euler's identity is $e^{i\pi} + 1 = 0$.

$$
\int_0^\infty e^{-x^2}\,dx = \frac{\sqrt{\pi}}{2}
$$

```math
\sum_{k=1}^{n} k = \frac{n(n+1)}{2}
```
````

## Table of contents

A `toc` container lists the headings of the page, as the box that opens and closes.

```md example
:::toc
:::
```
