# Start a site

You need [Bun](https://bun.sh). The site you start from is this one.

:::steps
### Copy the site

The engine is not on npm yet, so you need a copy of its repository. From its root, run these after
`bun install`. They build the engine and put this site, with the engine in it, in the directory you
name:

```bash
bun run --filter @davloom/docs-engine build
bun packages/docs-engine/scripts/check.ts --keep=/tmp/docs-site
```

The site uses the packages that are installed in the repository, so keep the repository where it is.

### Run it

In the directory of the site:

```bash
bun --bun run dev
```

Open the address it prints. A change to a page shows as soon as you save the file. While the packages
are those of the repository, formulas have a plain font here. The built site has the right one.

### Name it

In `src/site.ts`, change what the site is called and where it will be served:

```ts title="src/site.ts"
name: "Acme docs",
origin: "https://docs.acme.example",
repository: { url: "https://github.com/acme/docs" },
```

`origin` has no path and no slash at its end. `repository` is where the link **Edit this page** goes.

### Replace the pages

Write your own files in `content/` and list them in `src/site.ts`, as
[Pages and the sidebar](pages.md) shows. For the start page, change `src/words.ts` and
`src/routes/{-$locale}/index.tsx`.
:::

## The files

:::files
- content/
- scripts/
  - files.ts
- src/
  - routes/
  - site.ts
  - words.ts
  - content.ts
  - search.ts
  - Frame.tsx
  - Page.tsx
  - openapi.json
  - styles.css
- vite.config.ts
:::

| File               | What it holds                                                                   |
| ------------------ | ------------------------------------------------------------------------------- |
| `content/`         | The pages, in Markdown.                                                         |
| `scripts/files.ts` | Writes `sitemap.xml`, `llms.txt` and the Markdown of each page after the build. |
| `src/routes/`      | The addresses: `/`, `/docs/…` and `/api/…`.                                     |
| `src/site.ts`      | The name, the address, the languages, the list of pages and the API reference.  |
| `src/words.ts`     | The site's own words, such as the text of the start page.                       |
| `src/content.ts`   | Reads the files of `content/`.                                                  |
| `src/search.ts`    | The search, which loads when a reader first opens it.                           |
| `src/Frame.tsx`    | The top bar and the sidebar.                                                    |
| `src/Page.tsx`     | A page: its text and the links around it.                                       |
| `src/openapi.json` | The API that the reference describes.                                           |
| `src/styles.css`   | The styles of the design system, its theme and the engine.                      |
