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

## Mermaid diagrams

A `mermaid` fence holds a diagram in the syntax of [Mermaid](https://mermaid.js.org): a flowchart,
a sequence, class, state or entity relationship diagram, a Gantt chart, a pie chart and the others
Mermaid draws. Mermaid draws it as SVG when the page is built, so it is in the page's HTML and follows
the light and dark colors, like a `dot` diagram. A page loads Mermaid in the browser only when the
build could not draw one of its diagrams. A line `accTitle:` names the diagram for a screen reader
and `accDescr:` describes it; a reader can also open the diagram's text below it.

````md example
```mermaid
flowchart LR
  accTitle: How a WebDAV request is answered
  accDescr: A client sends a request to the Worker, which checks the key, then reads or writes the file in storage or answers 401.
  client([WebDAV client]) -->|PROPFIND, GET, PUT| worker[Worker]
  worker --> check{Key valid?}
  check -->|yes| storage[(Storage)]
  check -->|no| denied[401 Unauthorized]
```
````

A sequence diagram shows who sends what, in order:

````md example
```mermaid
sequenceDiagram
  accTitle: How a file is uploaded
  accDescr: The client sends PUT to the Worker, the Worker stores the file and answers 201 Created.
  participant C as WebDAV client
  participant W as Worker
  participant S as Storage
  C->>W: PUT /dav/notes.txt
  W->>S: Store the file
  S-->>W: Stored
  W-->>C: 201 Created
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
