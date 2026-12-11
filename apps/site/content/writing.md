# Writing the docs

Every page of this site is a Markdown file. Besides plain Markdown (with GitHub's tables, task
lists and strikethrough), a page can hold the blocks below, and those on the pages for
[files and code blocks](/docs/writing/code) and for [diagrams and math](/docs/writing/diagrams).
Each is written so that the file still reads well on GitHub: a fence, a GitHub alert or a `:::`
container, which GitHub shows as plain lines.

## Callouts

Write a GitHub alert, which GitHub draws too, or a container with the kind as its name. The kinds
are `note`, `info`, `tip`, `important`, `warning`, `danger` and `success`, and `title` replaces the
heading of the box.

```md example
> [!TIP]
> A GitHub alert becomes a callout here.

:::warning{title="Before you delete"}
A container takes **Markdown** inside it.
:::
```

A title can also follow the name in brackets, as in Docusaurus, and the names Fumadocs gives the
kinds work too: `warn` for `warning`, `error` for `danger` and `idea` for `tip`.

```md example
:::warn[Pages moved from Fumadocs]
Keep their callouts as they are.
:::
```

## Cards

A list of links in a `cards` container becomes a grid of cards. The text after the link, after a
dash, is the line under the title.

```md example
:::cards
- [Setup guide](quickstart.md) — Deploy Davloom and create your account.
- [Connect your device](connect.md) — Open it as a drive in Finder, Explorer or rclone.
:::
```

## Tabs

Put a `tab` container for each tab inside a `tabs` container. A reader's choice is kept: tabs with
the same `group`, or the same titles when there is none, open on it from then on, on this page and
on the next.

```md example
:::tabs{group=shell}
:::tab{title="macOS"}
Open **Terminal**.
:::

:::tab{title="Windows"}
Open **PowerShell**.
:::

:::
```

## Steps

Each heading in a `steps` container is a step, numbered and joined to the next by a line. The
steps are the headings of the highest level in the container, usually `###`; a smaller heading
under one stays inside that step.

```md example
:::steps
### Install

Run the installer.

### Sign in

Open the Dashboard.
:::
```

Headings can be steps without a container, as in Fumadocs: end a heading with `[step]`, or start
it with a number and a dot. Step headings that follow each other at one level make one list, which
ends at a higher heading or at a heading of the same level that is not a step. The tag and the
number do not show, and the steps are numbered in order. The site reads step headings when it is
built, so the preview of a Markdown example shows them as plain headings.

```md
### `bun install` [step]

### 2. `bun run build`
```

## Accordions

An `accordions` container holds `accordion` containers, which open and close. Add `open` to start
one open, and `type=single` on the group to keep one open at a time.

```md example
:::accordions
:::accordion{title="Is it free?" open}
Yes, on the Workers Free plan.
:::

:::accordion{title="Does it need Node?"}
No. It runs on Bun and on workerd.
:::

:::
```

## Headings

Each heading gets an anchor from its words, as GitHub and Fumadocs make one: in lower case, without
punctuation, with a hyphen for each space, and in the heading's own language, so the anchor of a
Chinese heading keeps its Chinese characters. A link written with the anchor such a heading had before, such
as `#section-2`, still finds it. Three marks at the end of a heading change what it gets:

- `[#anchor]` gives it the anchor you choose.
- `[!toc]` leaves it out of the list of sections beside the page.
- `[toc]` puts it in that list only, for a heading that a component draws.

### A heading with an anchor of its own [#own-anchor]

This heading ends in `[#own-anchor]`, so a link to it ends in `#own-anchor`.

### A heading left out of the list of sections [!toc]

This heading ends in `[!toc]`: it has an anchor, but the list of sections beside the page skips it.

## Reuse text from another file

A line with `::include[path]` puts the file at that path in its place: a Markdown file becomes
part of the page, and any other file a code block. The path starts from the page's own folder.
`#name` after it takes only a part: the text under the heading with that anchor, a
`:::section{#name}` container, or the lines of a code file between `#region name` and
`#endregion`. `lang=` and `meta=` set the code block's language and what follows it. An include
reads only the files of this repository: a path that leads outside it, or to something that is not
a plain file, stops the build with an error that names the page. A `.md` file included into an
`.mdx` page stays Markdown there: its braces and tags show as text, as on its own page. Where that
cannot be kept, such as a formula with braces in it, the build stops and names the page, the file
and its line.

```md
::include[./_includes/shared-note.md]

::include[./_includes/setup.sh#install]{meta='title="setup.sh"'}
```

The two lines above, written in this page, show this:

::include[./_includes/shared-note.md]

::include[./_includes/setup.sh#install]{meta='title="setup.sh"'}

## Frontmatter

A page can start with its `title` and `description` between two lines of `---`, as Fumadocs pages
do. They become the page's heading and the line under it. A page with a top-level heading of its own
keeps that heading. The guide to [files and code blocks](/docs/writing/code) starts this way.

```md
---
title: Files and code blocks
description: A file tree shows the layout of a project.
---
```
