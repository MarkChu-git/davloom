# Introduction

This site is made with the engine it describes. You write Markdown files and one list of them, and
the engine makes a documentation site: the pages, the sidebar, the search, a page for each operation
of your API, and the files that search engines and assistants read. Every page is written to HTML
when the site is built, so any web host can serve it.

:::cards
- [Start a site](start.md) — Copy this site, make it yours and run it.
- [Blocks of a page](writing.md) — Callouts, cards, tabs, steps and accordions in Markdown.
- [An API reference](api-reference.md) — Make a page for each operation of an OpenAPI document.
- [Publish the site](publish.md) — Build the site and serve its files from any host.
:::

## What the engine makes

- The text of each page, with code blocks, diagrams, formulas and blocks such as tabs.
- The top bar, the sidebar, the list of sections beside a page, and the search.
- An API reference with an example request in curl, JavaScript, Python and Go, such as
  [Add a pet](/api/add-pet).
- A light and a dark appearance, and as many languages as you add.
- `sitemap.xml`, `robots.txt`, `llms.txt` and a Markdown file of each page.

## What stays yours

The engine is a library, not a program that runs your site. The site is a small
[TanStack Start](https://tanstack.com/start) app of about 500 lines that you copy and change: its
routes, its theme and its start page are your own code.
