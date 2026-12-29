# Blocks of a page

A page is Markdown as GitHub reads it, with tables, task lists and strikethrough, and the blocks
below. Each example shows the text to write and what it becomes.

## Callouts

The kinds are `note`, `info`, `tip`, `important`, `warning`, `danger` and `success`. `title` replaces
the heading of the box.

```md example
:::warning{title="Before you delete an account"}
Its files are deleted too. **You cannot undo this.**
:::
```

A GitHub alert becomes the same box:

```md example
> [!TIP]
> GitHub draws this one as well.
```

## Cards

A list of links becomes a grid of cards. The text after the dash is the line under the title.

```md example
:::cards
- [Start a site](start.md) — Copy this site, make it yours and run it.
- [Publish the site](publish.md) — Build the site and serve its files from any host.
:::
```

## Tabs

Tabs that share a `group`, or that have the same titles, open together: a reader who picks one keeps
it on every page.

```md example
:::tabs{group=system}
:::tab{title="macOS"}
Open **Terminal**.
:::

:::tab{title="Windows"}
Open **PowerShell**.
:::

:::
```

## Steps

Each heading of the highest level in the container is a step. A smaller heading stays inside its step.

```md example
:::steps
### Install the app

Open the installer.

### Sign in

Enter your email address.
:::
```

## Accordions

Each part opens and closes. `open` starts one open, and `type=single` on the group keeps one open at
a time.

```md example
:::accordions
:::accordion{title="Which browsers work?" open}
The current version of every major browser.
:::

:::accordion{title="Can I change my address later?"}
Yes, on the page of your account.
:::

:::
```

## A list of the sections

Each page has the list of its sections beside it. To put one in the text too, write an empty
container:

```md example
:::toc
:::
```

`[!toc]` at the end of a heading leaves it out of both lists.
