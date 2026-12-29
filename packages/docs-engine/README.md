# @davloom/docs-engine

A static documentation site engine: it turns a description of a site and a set of Markdown files
into the pages, the navigation, the search, the sitemap and the files a model reads. It has the
Markdown renderer with its extra blocks, the code blocks and the diagrams, the page around them
(the top bar, the sidebar, the search, the language and color mode controls and the page layout),
and, beside them, everything that is computed from the site's pages: the languages and their
addresses, the navigation, the search index, the tags of a page's head, `sitemap.xml`, `robots.txt`,
`llms.txt`, `llms-full.txt` and the Markdown of each page. It is not on npm yet: until it has a
repository of its own, it is built and tested as a package here.

The engine names no site, address or copy. A host gives it a description, `defineDocsSite`, and the
text of its Markdown files, and keeps its own content, its theme, its landing page and the wiring of
its router.

## A site of your own

[`examples/docs-site`](../../examples/docs-site) is a whole site on TanStack Start, in about 500 lines:
pages, an API reference, the search and the files for search engines and models. Start from a copy of
it. Its pages are the guide to the engine: how to
[start a site](../../examples/docs-site/content/start.md),
[add and order pages](../../examples/docs-site/content/pages.md), write
[blocks](../../examples/docs-site/content/writing.md) and
[code](../../examples/docs-site/content/code.md), make an
[API reference](../../examples/docs-site/content/api-reference.md), add
[languages](../../examples/docs-site/content/languages.md), change
[the look](../../examples/docs-site/content/look.md) and
[publish](../../examples/docs-site/content/publish.md). This file lists everything the package has.
What a host needs besides its content:

- **The packages**: React 19.2 or later and `@astryxdesign/core` at the version this package names, with an
  Astryx theme such as `@astryxdesign/theme-neutral`.
- **Vite.** The formulas' stylesheet is imported in a way only Vite reads, so a host that renders on
  the server sets `ssr: { noExternal: ["@davloom/docs-engine"] }`. StyleX is not needed: the package
  has its styles compiled.
- **The styles**, in this order:

  ```css
  @import "@astryxdesign/core/reset.css";
  @import "@astryxdesign/core/astryx.css";
  @import "@astryxdesign/theme-neutral/theme.css";
  @import "@davloom/docs-engine/styles.css";
  ```

`bun run build` writes the package to `dist/`: the compiled modules, their types, `styles.css` and a
manifest. `bun run test:package` also packs it, puts it in a copy of the example outside this
repository, builds and type-checks that site and reads its pages. With
`bun scripts/check.ts --keep=<directory>` the site stays there, with its packages installed from npm. In this repository the engine is used
from its source, which a host compiles with StyleX, and `./heading-anchor.css` is a sheet of its own.

## What it renders

- `DocMarkdown`: GitHub Markdown plus callouts (`> [!NOTE]`, `:::tip`), cards, tabs, steps,
  accordions, a file tree, an inline table of contents, formulas (KaTeX, loaded only for a page that
  has one), `md example` fences, and code fences with a title, marked or numbered lines, diffs and
  `npm` fences shown in each package manager. A fence of `dot` or `graphviz` is drawn as an SVG
  diagram, laid out here with dagre, with no Graphviz. A fence of `mermaid` is drawn with
  [Mermaid](https://mermaid.js.org), as the next section says.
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
`./messages` (the messages alone, with no React), `./headings`, `./code` (`shell`, `useCopied`),
`./math` (`loadMathFor`, `mathLinks`), `./openapi` and `./reference` (an API reference) and the entries
of the next section: `./site`, `./content`, `./search`, `./seo` and `./build`.

## Mermaid diagrams

A host that does not use Mermaid pays nothing: it does not install `mermaid`, no build step loads
it and no page downloads it. A host that does:

1. Depends on `mermaid` and `playwright-core`, and adds `docsMermaid` from `./build` to its Vite
   plugins with the Markdown files to read (`files`), the palettes and font (`settings`, a
   `MermaidSettings`), the font stylesheets the diagrams use (`stylesheets`), and optionally the
   Chromium to start (`executablePath`). At build time the plugin opens each file, draws every
   `mermaid` fence in headless Chromium with the official package (`securityLevel: "strict"`),
   sanitises the SVG, merges the light and the dark drawing into one SVG whose colours are
   `light-dark()` pairs, and keeps it in `node_modules/.cache/docs-engine-mermaid`, keyed by the
   diagram's text, the Mermaid version and the settings. The SVG is in the prerendered HTML, so the
   page needs no script to show it.
2. Adds `/// <reference types="@davloom/docs-engine/mermaid-modules" />` and gives the engine its
   two virtual modules as a `DocsMermaid` (`diagrams` and `runtime`, each a dynamic import), through
   `DocsMermaidProvider` from `./mermaid` around the page.
3. Awaits `loadMermaidFor(source, host)` in the page's loader, next to `loadMathFor`. It loads the
   drawings only for a page with a `mermaid` fence.

When Chromium is missing or a drawing fails, the build warns and the page draws the diagram in the
reader's browser instead: `mermaid` is fetched then, only by that page. Set `required: true` (the site
does with `DAVLOOM_MERMAID_REQUIRED=1`) to make the build fail instead, as a production deploy should.
The page's Markdown file, `llms.txt`, `llms-full.txt` and the search index keep the diagram's text.

## Describing a site

A site is a description and Markdown. `defineDocsSite` checks the description (it throws for two
pages with one slug or file, or an address that is not one) and fills in the defaults; every other
piece is made from it by a function that takes the one before.

| Entry       | Function                                                         | What it makes                                                                                                                                                                                                                                                                                                                      |
| ----------- | ---------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `./site`    | `defineDocsSite(config)`                                         | The checked description, `DocsSite`.                                                                                                                                                                                                                                                                                               |
| `./site`    | `createLocales(site.languages)`                                  | The languages and their addresses: `LOCALES`, `withLocale`, `localeOfPath`, `withoutLocale`, `localeOfSegment`, `rememberLanguage` and `LANGUAGE_SCRIPT`, the inline script that takes a reader to the language they chose. Give its `<script>` `suppressHydrationWarning`: a development server and the browser compile it apart. |
| `./site`    | `createSiteNav(site)`                                            | The navigation: `pages`, `groups`, `docPath`, `markdownPath`, `neighbours`, `pageBySlug`, `pageByPath`, `prerenderedPaths`, `pageText` and `groupTitle` in a language, `resolveLink`, `editUrl`, `feedbackUrl`, `assistantUrl`.                                                                                                    |
| `./site`    | `createHead(site)`                                               | The tags of a page's head: `languageLinks` (canonical and one alternate per language, plus the default) and `pageMeta` (title, description, Open Graph and Twitter).                                                                                                                                                               |
| `./content` | `createDocsContent(nav, { sources?, meta?, load?, updated? })`   | `sourceOf` and `titleOf` a page in a language, `allSources`, `anchorAcross` and `settledFragment` (a reader's heading anchor carried to another language), `languageChoices`, `lastUpdated`; with `meta` and `load`, `loadSource`, `hasSource`, `loadAllSources` and `linksOf`, and `docsPageMeta`.                                |
| `./search`  | `buildIndex(nav, content.allSources(locale), locale)`            | The entries of a language's index; `searchIndex(entries, query)` ranks them.                                                                                                                                                                                                                                                       |
| `./search`  | `createDocsFinder(nav, entries)`                                 | The `find(query, locale)` the chrome's palette calls; it builds each language's index once, on first use.                                                                                                                                                                                                                          |
| `./seo`     | `createSeo(nav, { summary, full, extraPages?, extraSections? })` | `sitemapXml()`, `robotsTxt()`, `llmsTxt()` and `llmsFullTxt(sourceOf)`.                                                                                                                                                                                                                                                            |
| `./build`   | `siteFiles`, `writeSiteFiles({ nav, seo, root, outDir })`        | The files written beside the prerendered pages: each page's Markdown in each language at its address plus `.md`, in the fallback language where a page has no translation, and the four above. Node and Bun only.                                                                                                                  |
| `./build`   | `gitFileDates(root, files)`                                      | The date of each file's last commit, for "last updated".                                                                                                                                                                                                                                                                           |

`./site` loads no Markdown and no search index, so a root route and a landing page can import it
without pulling the renderer or the text of every page into their first script. `./content` holds the
text of every page and `./search` builds an index of it: import `./search` with a dynamic `import()`
when a reader first reaches for the search (the host's `search.load`).

### What a host provides

- **The description** (`DocsSiteConfig`): `name` and `origin` (no path or trailing slash);
  `languages` (`default`, a `list` of `{ tag, segment, name, ogLocale }` where the default language
  has the empty segment, and a `storageKey`); `groups` of pages, each `{ slug, file, label,
  description }`, in the order of the sidebar; `translationsRoot` (the other languages' files:
  `content/de/` below it, with the page's own path) and `translations` (a group's title and a page's
  label and description in a language); `repository` (`url`, and optionally `branch`,
  `feedbackLabel`, `feedbackTitle`, `feedbackBody`); `docsBase` (default `/docs`);
  `assistantPrompt`; and `shareImage` (`{ path, width, height }`: without one a page's head has no
  image tags).
- **The Markdown**, as an object from file to text. The engine reads no file and uses no bundler
  feature, so the host passes what its bundler read (`import.meta.glob(..., { query: "?raw",
  eager: true })` in a Vite host). A page's text must be in it for each language, at the file
  `nav.contentFile(page.file, locale)` names. A host that ships each page's text only with that
  page passes `meta` instead (what every page knows of each file: `docsPageMeta`, which the
  `docsMdx` plugin's `?docmeta` query gives) and `load` (a loader per file, as
  `import.meta.glob(..., { query: "?markdown", import: "default" })` gives), and awaits
  `loadSource` before a page renders: in the route's loader, and before a prerendered page hydrates. There is no front matter: a page's title is its
  first heading and its description is in the configuration.
- **Dates**, optionally: `updated(file)` of `createDocsContent`; `gitFileDates` finds them at build
  time.
- **The routes.** The host maps its router's paths to `nav.pageByPath` and `nav.prerenderedPaths`
  and renders a page with `DocPage` and `DocMarkdown`. Its search, theme and landing page are its own.

### A minimal site

```ts
import { createDocsContent } from "@davloom/docs-engine/content";
import { createSeo } from "@davloom/docs-engine/seo";
import { createHead, createSiteNav, defineDocsSite } from "@davloom/docs-engine/site";

const site = defineDocsSite<"en" | "pt-BR">({
  name: "Tinydocs",
  origin: "https://tiny.example",
  languages: {
    default: "en",
    list: [
      { tag: "en", segment: "", name: "English", ogLocale: "en_US" },
      { tag: "pt-BR", segment: "pt", name: "Português", ogLocale: "pt_BR" },
    ],
    storageKey: "tiny-language",
  },
  translationsRoot: "content",
  translations: {
    "pt-BR": { pages: { "content/index.md": { label: "Início", description: "O que é." } } },
  },
  repository: { url: "https://git.example/tiny/docs" },
  groups: [
    {
      title: "Start",
      pages: [{ slug: "", file: "content/index.md", label: "Home", description: "What it is." }],
    },
  ],
});

const nav = createSiteNav(site); //   nav.docPath(page, "pt-BR") is "/pt/docs"
const head = createHead(site);
const content = createDocsContent(nav, {
  sources: { "content/index.md": "# Tinydocs\n", "content/pt-BR/index.md": "# Tinydocs\n" },
});
const seo = createSeo(nav, {
  summary: "Tinydocs is a tiny documentation site.",
  full: { title: "Everything in one text", note: "all the pages in full." },
});
```

`seo.sitemapXml()` and the other files are written by `writeSiteFiles` from a build script, once
the pages are prerendered. `src/site/fixture.ts` is a complete site of two languages and five pages
that the tests of every piece above run on: it proves the engine needs nothing of any real site.

## An API reference from an OpenAPI document

`./openapi` reads an OpenAPI document (3.0 or 3.1, parsed JSON) into the data of a reference. It has
no component and no dependency, so a build can import it to list the addresses to prerender.
`./reference` draws the pages from that data.

| Function                                        | What it makes                                                                                                                                                                                                                    |
| ----------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `readOpenApi(document, options?)`               | `operations` and `groups`, each operation with its address, parameters, body, answers and an example of each; `operationBySlug`, `neighbours`, `securitySchemes`, `serverUrl` and `reader`, which answers for any single schema. |
| `createRequests(reference, options?)`           | `samplesOf(operation)`: the example request in curl, JavaScript, Python and Go; `requestOf(operation)`: the same call as data.                                                                                                   |
| `typeScriptOf(reader, schema, name, options?)`  | The TypeScript of a schema and of every named schema it points to, with the descriptions as doc comments.                                                                                                                        |
| `successOf(operation)`, `refusalsOf(operation)` | The first answer of success, and each body the operation refuses with, once, with its statuses. A `default` is a refusal beside an answer of success, and the answer itself without one.                                         |

```ts
import { createRequests, readOpenApi } from "@davloom/docs-engine/openapi";
import document from "./openapi.json";

const reference = readOpenApi(document);
const { samplesOf } = createRequests(reference);
```

`requests.accessOf(operation)` says how a call is let in, `requests.variablesOf(operation)` which
environment variables the examples read, and `operationMarkdown(host, operation, t)` writes the whole
operation as Markdown, for `llms-full.txt`.

That is all a document needs that names its server, its tags and its security. The options say what a
document does not:

- **Examples.** The document's own are used first: `example` and `examples` of a parameter, a body, an
  answer and a schema, then a schema's `default`. Where there is none, a value is made from the type.
  A parameter is not made up: one the call must have reads `<its name>`, and any other is left out.
  `readOpenApi`'s `examples` gives better ones by operation id, and goes over all of them.
- **Names and groups.** `titles` by operation id, `groupOf` and `groupOrder`. Without them an
  operation is called by its summary and listed under its first tag, in the order of `tags`.
- **The address.** `createRequests`'s `base`: the address itself, or `{ env: "NAME" }` for examples
  that read it from the environment. Without it the document's first server is used, or the variable
  `API_URL` when that is relative or missing. Servers of a single path or operation are not read.
- **Keys and sessions.** A key never appears in an example: each reads it from the environment
  (`API_KEY`, `API_TOKEN`, `API_USER` and `API_PASSWORD`, or one named after its scheme when there are
  several schemes). Bearer, basic, OAuth 2, OpenID Connect and API keys in a header, a query or a
  cookie are written from the document; `auth` writes a scheme another way. A key in the query is
  written as the variable holds it, so one with signs such as `+` has to be percent-encoded there.
  A document that says nothing of security gets no sentence about it, because many of those APIs do
  need a key: say it in `accessOf`, or write `security: []` in the document where it is open.
- **Headers** that the document does not list: `headers(operation)`.

An operation whose body is not JSON, such as an upload or a form, has no example request: `samplesOf`
gives an empty list and `otherBody` names the type. A GET with a body has none in JavaScript, whose
`fetch` refuses to send it. A scheme that answers a challenge or signs each call (`digest`, mutual
TLS) is named in `security` and left out of the examples, unless `auth` writes it. Fields and examples
are worked out when they are first read, so a page pays only for its own operation. A `$ref` to another file is not followed, so bundle such a
document first.

### Its pages

`./reference` has the components. Each asks the site for what it needs through one object of plain
values and functions, `ReferenceHost`:

| Field               | What it is                                                                                                                                   |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `reference`         | What `readOpenApi` gave.                                                                                                                     |
| `requests`          | What `createRequests` gave.                                                                                                                  |
| `hrefOf(operation)` | The address of an operation's page.                                                                                                          |
| `textOf`            | Optional. The title and summary of an operation, such as a translation. By default the document's.                                           |
| `groupTitle`        | Optional. The title of a group.                                                                                                              |
| `describe`          | Optional. Any other text of the document, in the language of the page.                                                                       |
| `accessOf`          | Optional. What a call must send to be let in, as a line of Markdown. By default a sentence for each security scheme, made from the document. |

```tsx
const host = {
  reference,
  requests: createRequests(reference),
  hrefOf: ({ slug }) => `/api/${slug}`,
};

<DocsShell navigation={{ label: "API", entries: operationSidebarEntries(host, operation) }}>
  <DocsOperation
    host={host}
    operation={operation}
    pageUrl={`https://example.com/api/${operation.slug}`}
  />
</DocsShell>;
```

- `DocsOperation`: the page of an operation: its path, who may call it, the example request in each
  language, its parameters (path, query, header and cookie), its body, its answers and the copy buttons
  for their TypeScript. `access`, `requestNote` and `responsesNote` replace or add to what the engine says.
- `DocsOperationList`: every operation under its group, for the start of a reference.
- `operationSidebarEntries(host, current)`: the entries of the sidebar.
- `FieldList` and `MethodToken`: the rows of a schema's fields and the mark of a method, for a page of
  the host's own.

The words are the engine's `ref.*` messages, which follow `DocsEngineProvider` as all others do.

## MDX pages (optional)

A site may write some pages in MDX: Markdown with React components. It is off until the host turns
it on, and a page is MDX only when its file ends in `.mdx`. A site that does not turn it on has no
MDX compiler in its build and no MDX code on any page, and its Markdown pages render as before.

| Entry         | Export                                                        | What it is                                                                                                                                                                                                                                                                                                        |
| ------------- | ------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `./mdx/vite`  | `docsMdx(options?)`                                           | The Vite plugin (Node and Bun only). It compiles each `.mdx` file with the official `@mdx-js/mdx` at build time, and serves `file.mdx?markdown`: the page's Markdown, for the search, the table of contents, the `.md` file and the page actions. `options.remarkPlugins` run before the engine's own.            |
| `./mdx/vite`  | `compileMdx(source, path, options?)`, `markdownOfMdx(source)` | The compiler and the Markdown of a page, without Vite.                                                                                                                                                                                                                                                            |
| `./mdx/pages` | `createMdxPages(import.meta.glob("…/*.mdx"))`                 | `isMdx(file)`; `load(file)`, which a route's loader awaits so the page prerenders whole; and `Page`, the page to pass to `DocPage`'s `body`. Each page is a script of its own that only its page loads. It imports no component, so a route's loader may import it.                                               |
| `./mdx`       | `mdxComponents`                                               | The components a page may name, drawn by the engine's own blocks so an MDX page looks like a Markdown page: `Callout`, `Cards` and `Card`, `Tabs` and `Tab`, `Steps` and `Step`, `Accordions` and `Accordion`, `Files`, `Folder` and `File`, `InlineTOC`, and `a`, `img` and `code` inside a line of a component. |

To turn it on, a Vite host:

1. adds `docsMdx()` before its other plugins in `vite.config.ts`;
2. adds the `.mdx` files' Markdown to `createDocsContent`'s `sources`
   (`import.meta.glob("…/*.mdx", { query: "?markdown", import: "default", eager: true })`), or
   their `?docmeta` to its `meta` and their `?markdown` without `eager` to its `load`, so the
   navigation, the search, the table of contents, `sitemap.xml`, `llms.txt`, the last-updated date
   and the other language's fallback treat an MDX page as any page;
3. makes `createMdxPages` from `import.meta.glob("…/*.mdx")`, awaits `load` in the docs route's
   loader, and passes `body={<Page file={file} components={mdxComponents} />}` to `DocPage` for a
   file `isMdx` knows. The host adds its own components to that map.
4. awaits `load` for the page in the window before it hydrates a prerendered page (with TanStack
   Router, in the router's `hydrate` option, as `apps/site/src/router.tsx` does). A loaded page is
   drawn with no Suspense boundary, so the page hydrates in one pass with its frame; a page that was
   not loaded first would not match the prerendered HTML, and React would draw it again.

The Markdown of an MDX page, which the `.md` file, `llms-full.txt`, the search and the page actions
use, is its source with its `import` and `export` lines and its `{/* comments */}` cut out; the JSX
stays as it was written (as Fumadocs' `remark-llms` does). The search reads a component tag as the
text of its quoted attributes.

Inside the page, the build cuts the Markdown between components out of the source and draws it with
the same renderer as a Markdown page (`DocMarkdown`), so headings, anchors, code and links are the
same. Write a heading as `## Title` at the start of its line, also inside a component: the build
stops with the file and line on a heading that is indented or underlined, because the table of
contents could not link to it.

**MDX is code.** A `.mdx` file runs as JavaScript in the build and in every reader's browser, with
the rights of the site. Treat it as source code of the site, written and reviewed by its maintainers,
never as content from a reader or another untrusted source. The engine compiles only the files the
host's build gives it, at build time; it has no way to compile MDX in the browser or on a request.

## What it draws around a page

- `DocsShell` (`./chrome`): the top bar with the brand, the links, the search button, the language
  menu, the color mode toggle and the actions the host adds; the sidebar; the phone menu; and the
  search palette, which loads only when the reader asks for it. It takes `brand`, `links`,
  `navigation` (the sidebar: pages and titled groups of pages) and `actions`. Draw it in a layout route above the pages, not in each page: it then stays, with the sidebar's scroll and open folders, while a reader moves between them.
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
read files, route or choose a theme; those stay with the host, which passes in what it read (see
"Describing a site").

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

One thing a host should know. The root route of a site should import only `./chrome`'s
`DocsNavigationProvider` and `DocsLink`, never `DocsChromeProvider` and the shell, so the page
chrome is not in the first script of every page.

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
`src/site/tinysite.test.ts` checks the other way: a site with no Davloom in its description gets no
Davloom in anything the engine writes.

## License

[MIT](LICENSE), unlike the rest of this repository. [THIRD_PARTY.md](THIRD_PARTY.md) lists the
projects whose code or ideas the engine follows, with their licenses.
