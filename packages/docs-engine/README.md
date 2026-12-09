# @davloom/docs-engine

The part of the Davloom website that turns a page of Markdown into a documentation page: the
Markdown renderer with its extra blocks, the code blocks and the diagrams, and the page around
it: the top bar, the sidebar, the search, the language and color mode controls and the page
layout. It was moved out of
`apps/site` without a change to what a reader sees, and is meant to become a package of its own.
It is private to this repository until then.

## What it renders

- `DocMarkdown`: GitHub Markdown plus callouts (`> [!NOTE]`, `:::tip`), cards, tabs, steps,
  accordions, a file tree, an inline table of contents, formulas (KaTeX, loaded only for a page that
  has one), `md example` fences, and code fences with a title, marked or numbered lines, diffs and
  `npm` fences shown in each package manager. A fence of `dot` or `graphviz` is drawn as an SVG
  diagram, laid out here with dagre, with no Graphviz.
- `headingsOf` and `headingSlug` (also alone, with no React or StyleX, as
  `@davloom/docs-engine/headings`): the headings of a Markdown file with the anchor the renderer gives
  each, for a search, a table of contents or a link checker.
- `shell`: a code language for Astryx's `CodeBlock` that paints shell commands.
- `loadMathFor` and `mathLinks`: load KaTeX before a page that has a formula renders, and the
  stylesheet link that page's `<head>` needs.

The package entry (`@davloom/docs-engine`) has all of the above. A host's modules that load before
the first page of documentation do should import the parts that leave the renderer out, so a
visitor of the landing page does not download it: `./chrome` (the shell, the host, `DocsLink` and
`lazyOptional`), `./page` (the parts of a page that have no Markdown), `./i18n` (the provider and the messages),
`./messages` (the messages alone, with no React), `./headings`, `./code` (`shell`, `useCopied`) and
`./math` (`loadMathFor`, `mathLinks`).

## What it draws around a page

- `DocsShell` (`./chrome`): the top bar with the brand, the links, the search button, the language
  menu, the color mode toggle and the actions the host adds; the sidebar; the phone menu; and the
  search palette, which loads only when the reader asks for it. It takes `brand`, `links`,
  `navigation` (the sidebar: pages and titled groups of pages) and `actions`.
- `DocsLink`: an anchor that navigates through the host without a reload. Give it to Astryx's
  `LinkProvider` so every Astryx link does the same.
- `DocPage` (the package entry): the layout of a page of documentation. The breadcrumb, the
  buttons for the text of the page, the Markdown, the links to edit and give feedback, the date of
  the last update, the table of contents (folded on a phone, beside the page on a wide window) and
  the cards to the page before and after.
- `PageActions`, `Pager` and `TocRail` (`./page`): the parts of that layout alone, for a page that
  has no Markdown, such as a page of an API reference. `TocRail` takes a `renderTree` function, so a
  host can draw the tree of headings with its own component.
- `createAppearance(storageKey)` (`./chrome`): the color mode a reader chose, kept in
  `localStorage`, with the script for `<head>` that sets it before the page paints.

The engine is built on Astryx components and StyleX, as the rest of the repository is. It does not
read files, route, build a search index or choose a theme; those stay with the host.

## The seam: the host of the chrome

The chrome never imports a router, a search index or a store. The host describes itself with one
object of plain values and functions, `DocsChromeHost`, and puts it in `DocsChromeProvider`:

| Field                      | What it is                                                                                                                                                                                                   |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `pathname`                 | The address of the page that is open. The phone menu closes when it changes.                                                                                                                                 |
| `navigate(href)`           | Opens a page of the site without a reload.                                                                                                                                                                   |
| `replaceUrl(href)`         | Changes the address without a new entry in the history (the heading a reader scrolled to).                                                                                                                   |
| `languages`                | The languages of this page: `{ locale, name, href }` each, where `href` is the same page in that language.                                                                                                   |
| `rememberLanguage(locale)` | Called when a reader picks a language, so the host can keep it.                                                                                                                                              |
| `settleFragment?(request)` | Optional. Gives the heading anchor to scroll to when the address has a fragment that a language has no heading for.                                                                                          |
| `search.load()`            | Resolves to `find(query, locale)`, which returns `{ href, label, detail, group }` results, at once or in a promise. Called on the first sign of interest, so the index loads only for a reader who searches. |
| `appearance`               | `{ subscribe, getMode, setMode }`: the color mode, as a store. `createAppearance` makes one.                                                                                                                 |

`DocsNavigationProvider` alone carries `navigate`, for the modules of a host's root route that need
`DocsLink` but not the chrome. The chrome's own words (`nav.*`, `theme.toggle`, `language.label`,
`search.*`, `doc.*`, `pager.*`) are in the engine's two catalogs and follow `DocsEngineProvider`.
`src/chrome/chrome.test.tsx` runs the chrome against a fake host with no router.

Two things a host should know. The root route of a site should import only `./chrome`'s
`DocsNavigationProvider` and `DocsLink`, never `DocsChromeProvider` and the shell, so the page
chrome is not in the first script of every page. And the mask in the color mode toggle keeps the id
`davloom-theme-bite`: it is in the HTML of every page of `apps/site`, so renaming it would change
them all.

## What the host provides

1. **Astryx styles and theme.** The host loads Astryx's CSS and a theme, as it does for any Astryx
   page, and compiles StyleX (`@stylexjs/unplugin`). The engine's source is TypeScript, exported
   directly, so the host's bundler compiles it.
2. **One stylesheet import.** `@import "@davloom/docs-engine/heading-anchor.css"` in the host's
   global stylesheet draws the `#` that appears beside a heading.
3. **A language, through `DocsEngineProvider`.** See below.
4. **Optionally, the page's context.** `PageHeadings` gives the blocks of a page its headings (for
   the inline table of contents), and `PageLinks` gives them the function that resolves the links of
   Markdown that a code fence holds. Both are React context providers around `DocMarkdown`.
5. **The Markdown.** The host reads it and passes `source`. Links are the host's too: it rewrites
   them before rendering, and the engine renders plain `<a>`, so no router is imported.

## The seam: words and language

The engine's own words (the title of a callout, the label of the copy button of a code block, the
name of a diagram, the error of one that cannot be drawn) are in `src/i18n/messages.ts` in English
and Simplified Chinese, typed as `EngineMessages`. A test keeps both languages in step.

```tsx
<DocsEngineProvider locale="zh-CN" messages={{ "diagram.failed": "…" }}>
  <DocMarkdown source={markdown} />
</DocsEngineProvider>
```

- `locale` is a BCP 47 tag. `en` and `zh-CN` have words in the engine. Any other tag gets English,
  unless the host gives every message in `messages`.
- `messages` is optional and partial. A message the host gives wins; every other message is the
  engine's in `locale`. A host that words everything in one catalog can pass the whole catalog.
- Without a provider the blocks speak English.
- `useEngineT()` is the hook the blocks use, and `engineTranslator(locale, messages?)` is the same
  without React. `engineEn`, `engineZhCN`, `ENGINE_CATALOGS` and `ENGINE_MESSAGE_KEYS`, also
  exported alone, with no React, as `@davloom/docs-engine/messages` (`en`, `zhCN`), let a host
  spread the engine's messages into its own catalog, as `apps/site` does, so its tests of wording
  and of both languages cover the engine's words too.

The engine imports nothing from `apps/site`. `src/independence.test.ts` fails when a file of the
engine names `apps/site`, `@davloom/site`, a relative path outside the package, another package of
this repository, or a package that `package.json` does not declare.
