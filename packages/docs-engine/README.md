# @davloom/docs-engine

The part of the Davloom website that turns a page of Markdown into a documentation page: the
Markdown renderer with its extra blocks, the code blocks and the diagrams. It was moved out of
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
visitor of the landing page does not download it: `./i18n` (the provider and the messages),
`./messages` (the messages alone, with no React), `./headings`, `./code` (`shell`, `useCopied`) and
`./math` (`loadMathFor`, `mathLinks`).

The engine is built on Astryx components and StyleX, as the rest of the repository is. It does not
read files, route, search or choose a theme; those stay with the host.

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
