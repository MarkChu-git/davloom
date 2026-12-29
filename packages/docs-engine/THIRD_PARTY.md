# Third-party code in the documentation engine

`@davloom/docs-engine` is under the [MIT license](LICENSE). It follows or ports the parts of other
projects below, each under the license quoted at the end.

## Fumadocs: the page actions

The page actions in `@davloom/docs-engine` (`PageActions.tsx`) follow the "Open" popover of
[Fumadocs](https://github.com/fuma-nama/fumadocs) (`page-actions.tsx` in its base UI layouts): a
popover of plain links that each open in a tab of their own, and the sentence that asks an assistant
to read the page's Markdown file, with the address ChatGPT takes it in (`prompt`). The code is
written with Astryx and StyleX. Fumadocs is MIT-licensed, Copyright (c) 2023 Fuma.

## Fumadocs: the Mermaid fallback

When a Mermaid diagram was not drawn at build time, `@davloom/docs-engine` draws it in the reader's
browser with `MermaidClient.tsx`, which follows the Mermaid renderer of the Fumadocs documentation
(`markdown/mermaid.mdx`): one promise per diagram text kept in a cache, `useSyncExternalStore` to
render only on the client, a `MutationObserver` that redraws the diagram when the page changes between
light and dark, and `use()` on a lazy `import` of `mermaid` followed by `mermaid.initialize` and
`mermaid.render`. The idea of turning a fence whose language is `mermaid` into a component comes from
Fumadocs' `remark-mdx-mermaid`. The build-time drawing, the sanitiser, the merge of the light and dark
drawings and the loading and error states are the engine's own. Fumadocs is MIT-licensed, Copyright (c)
2023 Fuma.

## Fumadocs: the MDX components and the Markdown of an MDX page

The MDX support in `@davloom/docs-engine` (`src/mdx/components.tsx`, `src/node/mdxMarkdown.ts`)
follows Fumadocs 16.20.3 (`fumadocs-ui` and `fumadocs-core`):

- the map of components a page may name, `mdxComponents`, has the shape of `fumadocs-ui`'s
  `defaultMdxComponents` (`a`, `img`, `code`, `Card`, `Cards`, `Callout`), plus the components and
  props of its `Tabs` and `Tab` (`items`, `value`, `title`, `groupId`), `Steps` and `Step`,
  `Accordions` and `Accordion` (`type`, `title`), `Files`, `Folder` and `File` (`name`), and
  `InlineTOC`;
- `Callout` takes the kinds `fumadocs-ui` takes, with its aliases (`warn` for `warning`, `error` for
  `danger`, `idea` for `tip`) and `info` when none is given (`resolveAlias` in `callout.tsx`);
- the Markdown of an MDX page cuts the page's `import` and `export` statements out of the source by
  their place in the MDX syntax tree and keeps the rest as written, as `fumadocs-core`'s
  `remark-llms` does.

The components draw the engine's own Astryx and StyleX blocks; no Fumadocs code or style is bundled.
Fumadocs is MIT-licensed, Copyright (c) 2023 Fuma.

## Fumadocs and github-slugger: what a writer adds to a page

`@davloom/docs-engine` reads these by hand, following Fumadocs 16.20.3 (`fumadocs-core`); no
Fumadocs code is bundled:

- the anchor of a heading follows [github-slugger](https://github.com/Flet/github-slugger) 2.0.0,
  which Fumadocs' `remark-heading` uses: the same rule for the characters it keeps and the same
  numbering of an anchor already taken (`headingSlug` and `headingsOf` in `src/markdown/headings.ts`);
  github-slugger is ISC-licensed, Copyright (c) 2015, Dan Flettre;
- the marks at the end of a heading, `[#id]`, `[!toc]` and `[toc]`, of `remark-heading` and
  `remark-toc`;
- `::include[path#part]` and `<include>` with `lang`, `meta` and `cwd`, Markdown sections and
  headings as parts, and the VS Code region markers of code files, of `remark-include`
  (`src/markdown/include.ts`);
- the `package-install` fence of `remark-npm`, the code block meta `lineNumbers=N`, `noCopy` and
  `tab-group` of `rehype-code` and `remark-code-tab`, the `:::name[label]` title of
  `remark-directive-admonition`, and a page's `title` and `description` in its frontmatter as its
  header (`src/markdown/frontmatter.ts`).

Fumadocs is MIT-licensed, Copyright (c) 2023 Fuma.

## Fumadocs: the Graph View

The map of the links between pages in `@davloom/docs-engine` (`src/graph/`) follows the Graph View of
the Fumadocs documentation (`apps/docs/lib/build-graph.ts` and `apps/docs/components/graph-view.tsx`):

- the graph has the shape of `build-graph.ts`: a node for each page, with its address, title and
  description, and a link from a page to each page its content links to;
- the map follows `graph-view.tsx`: a force layout with a link, a many-body and a collision force, a
  circle for each page with its title under it, the page under the pointer and its neighbours lit in
  the accent color, and a click on a page opens it.

The links are read from the engine's own content index instead of a compiled MDX tree, the layout is
computed once and with the same result on every run, the map is drawn with TanStack Charts, Astryx
and StyleX, and the keyboard path, the lists of links and the text without scripts are the engine's own.
No Fumadocs code or style is bundled. Fumadocs is MIT-licensed, Copyright (c) 2023 Fuma.

## Fumadocs: the sidebar's tree, the layout options and the not-found page

The logic of these parts of `@davloom/docs-engine` is ported from Fumadocs 16.20.1 (`fumadocs-core`
and `fumadocs-ui`), adapted to the engine's description of a site and drawn with Astryx and StyleX:

- the walks over the sidebar's tree in `src/site/tree.ts`: `flattenTree`, `findPath` and
  `findSiblings` of `fumadocs-core/page-tree`, `getBreadcrumbItemsFromPath` of
  `fumadocs-core/breadcrumb` (a folder whose index is the page left out, the page and the separators
  as options), the `defaultOpen` rule of `fumadocs-ui`'s `SidebarFolder` (a folder that cannot fold,
  that holds the page, that says so, or that is no deeper than `defaultOpenLevel`), and the test of
  `fumadocs-core`'s `Link` for an address on another site;
- which link of the top bar is marked and where each shows (`src/chrome/links.ts`): `isActive` of
  `fumadocs-ui/utils/urls` and the `on` placement of `useLinkItems`;
- the page-wide keys (`src/chrome/hotkey.ts`, `ThemeHotKey.tsx` and the search's `hotKey` in
  `DocsShell.tsx`): `fumadocs-ui/utils/hotkey` and the `theme.hotKey` and `search.hotKey` options of
  its root provider, which leave a key alone while it is being composed or another handler took it;
- the color mode control (`src/chrome/ThemeSwitch.tsx` and `changeMode.ts`): the `light-dark` and
  `light-dark-system` modes of `fumadocs-ui`'s `ThemeSwitch`, and its fade from one mode to the
  other with a View Transition;
- the not-found page (`src/page/NotFound.tsx`): the parts of `fumadocs-ui`'s `DefaultNotFound`;
  the pages it suggests (`src/site/suggest.ts`) are the engine's own;
- the fallback language (`src/site/locales.ts` and `src/content/content.ts`): `fallbackLanguage`
  of `fumadocs-core/i18n`, which shows a page in that language when it has no translation.

No Fumadocs package, component or style is bundled; the ported logic is used under Fumadocs' MIT
license.

## Fumadocs: the marks and the groups of the search's results

Two parts of the search of `@davloom/docs-engine` follow Fumadocs 16.20.1 (`fumadocs-core`):

- the words to mark in a result (`markedParts` in `src/search/match.ts`) follow
  `buildRegexFromQuery` of `fumadocs-core/search` (`src/search/highlight.ts`): every word found
  case-blind, the longest first where two start at one place. It builds no pattern from the words:
  it finds them in a lower-case, accent-free form of the text and marks whole graphemes, and it
  takes the words the search met (a typo or another form marks the word on the page). The palette
  draws the marks as `<mark>` elements with StyleX, in the place of Fumadocs' CSS Custom Highlight;
- the results of a query are listed under their page (`page` on a result, which the palette uses as
  the group of an Astryx `CommandPalette`), as `searchAdvanced` of `fumadocs-core/search` groups its
  hits by `page_id` (a group is a page's address, its heading the page's name).

The matching itself (the words a query meets as typed, by another form, with a typo, and Chinese and
Japanese split with `Intl.Segmenter`) and the ranking are the engine's own; Fumadocs leaves them to an
engine (Orama), whose rule it keeps: a typo is tolerated, but the words as typed rank first. No
Fumadocs package, component or style is bundled; the ported logic is used under Fumadocs' MIT
license.

## Fumadocs: a page on paper

The print styles of `@davloom/docs-engine` follow the guide "Export PDF" of Fumadocs 16.20.1
(`apps/docs/content/docs/(framework)/[framework]/guides/export-pdf.mdx`): on paper the sidebar
(and here the top bar, the lists of sections and the pager) is hidden with `@media print`, and an
accordion prints its title and its content (`PrintingAccordion`); the tabs print every panel under
its label in the same way. The engine writes it as StyleX conditions and one hook,
`usePrinting` in `src/markdown/printing.ts`, which follows `beforeprint`, `afterprint` and the
`print` media query. No Fumadocs package, component or style is bundled; the idea is used under
Fumadocs' MIT license, quoted in full below.

## Fumadocs: the example request in several languages

The example request of each operation of an API reference in `@davloom/docs-engine`
(`src/openapi/requests.ts` and `literals.ts`) follows the
code usage generators of Fumadocs 16.20.1 (`fumadocs-openapi`, `src/requests/generators/`
`javascript.ts`, `python.ts`, `go.ts` and `curl.ts`): one description of the call written as a
`fetch()` call, a `requests.request()` call and a Go `http.NewRequest()`, and `pythonValue` follows
`generatePythonObject` of `python.ts`. The engine writes the
address, the keys and the headers its host describes into each, and its pages show them on tabs whose choice is kept across pages, in the place of
Fumadocs' usage tabs. No Fumadocs package, component or style is bundled; the ported logic is used
under Fumadocs' MIT license, quoted in full below.

## Fumadocs: a file tree from a `files` code block

`parseFileTree` in `@davloom/docs-engine` (`src/markdown/structure.ts`) is ported from
`parseFileTree` in `remark-mdx-files.ts` of Fumadocs 16.20.1 (`fumadocs-core`, `src/mdx-plugins/`):
the box-drawing marks are dropped from each line, and a name goes under the nearest name above it
that starts at an earlier column. The engine draws the result with its own Astryx and StyleX file
tree, the one a `:::files` container draws; Fumadocs' `<auto-files>` is not ported. No Fumadocs
package, component or style is bundled; the ported logic is used under Fumadocs' MIT license,
quoted in full below.

## Fumadocs: steps written as headings

`@davloom/docs-engine` makes steps of headings (`src/markdown/stepHeadings.ts`) as Fumadocs' Remark
Steps does (`remark-steps.ts` in `fumadocs-core` and `groupSteps` and `stepHook` in its
`shared/steps.ts`): a heading that ends with `[step]` or starts with a number and a dot is a step,
the steps one after another at one level make one list, a heading above their level or one of their
level that is no step ends it, and deeper steps make a list inside their step. The engine writes
each list as its own `:::steps` container, on the page's text, instead of wrapping syntax tree
nodes. Fumadocs is MIT-licensed, Copyright (c) 2023 Fuma.

## Fumadocs and Shiki: the notations of a code block

The notation comments of a code block (`readMarkers` in `src/markdown/prepare.ts`) follow the ones
Fumadocs' code blocks take from Shiki's notation transformers (`@shikijs/transformers`, with the
`v3` way of counting lines that Fumadocs sets): `[!code highlight:3]` marks three lines, from the
line it ends or, when its comment is a line of its own, from the next line; a comment with nothing
else in it goes, and one with words keeps them; and `[\!code ...]` shows the notation as written.
The code is the engine's own. Fumadocs is MIT-licensed, Copyright (c) 2023 Fuma; Shiki is
MIT-licensed, Copyright (c) 2021 Pine Wu and Copyright (c) 2023 Anthony Fu.

## The licenses

Fumadocs:

```text
MIT License

Copyright (c) 2023 Fuma

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

github-slugger:

```text
Copyright (c) 2015, Dan Flettre <fletd01@yahoo.com>

Permission to use, copy, modify, and/or distribute this software for any purpose with or without fee is hereby granted, provided that the above copyright notice and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.
```
