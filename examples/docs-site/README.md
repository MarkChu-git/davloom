# A documentation site made with the engine

Two Markdown pages, an API reference made from `src/openapi.json`, a search, a light and a dark
appearance, and the files that search engines and models read. Every page is prerendered to HTML.

| File               | What it holds                                                              |
| ------------------ | -------------------------------------------------------------------------- |
| `content/`         | The pages, in Markdown.                                                    |
| `src/site.ts`      | The site's name and address, the list of its pages, and the API reference. |
| `src/Frame.tsx`    | The top bar and the sidebar.                                               |
| `src/Page.tsx`     | A page of the documentation.                                               |
| `src/routes/`      | The addresses: `/`, `/docs/…` and `/api/…`.                                |
| `src/styles.css`   | The design system, its theme and the engine's styles.                      |
| `scripts/files.ts` | Writes `sitemap.xml`, `llms.txt` and the rest after the build.             |

The engine is not on npm yet, so an install here finds no `@davloom/docs-engine`. From the root of
this repository, this puts a copy with the built engine in a directory of your choice:

```bash
bun run --filter @davloom/docs-engine build
bun packages/docs-engine/scripts/check.ts --keep=/tmp/docs-site
```

Then, in that directory, `bun --bun run dev` starts the site, and `bun --bun run build` writes it to
`dist/client`.
