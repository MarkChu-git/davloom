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

Each `###` heading in a `steps` container is a step, numbered and joined to the next by a line.

```md example
:::steps
### Install

Run the installer.

### Sign in

Open the Dashboard.
:::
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
