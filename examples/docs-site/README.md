# A documentation site made with the engine

The documentation of the engine, as a site to copy: its pages in `content/` say how to add pages,
write blocks, make an API reference, add a language, change the look and publish. It also has an API
reference made from `src/openapi.json`, a search, a light and a dark appearance, and the files that
search engines and models read. Every page is prerendered to HTML.

| File               | What it holds                                                                             |
| ------------------ | ----------------------------------------------------------------------------------------- |
| `content/`         | The pages, in Markdown.                                                                   |
| `src/site.ts`      | The site's name and address, its languages, the list of its pages, and the API reference. |
| `src/words.ts`     | The site's own words, in each language.                                                   |
| `src/Frame.tsx`    | The top bar and the sidebar.                                                              |
| `src/Page.tsx`     | A page of the documentation.                                                              |
| `src/routes/`      | The addresses: `/`, `/docs/…` and `/api/…`, in each language.                             |
| `src/styles.css`   | The design system, its theme and the engine's styles.                                     |
| `scripts/files.ts` | Writes `sitemap.xml`, `llms.txt` and the rest after the build.                            |

The engine is not on npm yet, so an install here finds no `@davloom/docs-engine`. From the root of
this repository, this puts a copy in a directory of your choice, with the built engine beside it as
`docs-engine.tgz` and its packages installed:

```bash
bun run --filter @davloom/docs-engine build
bun packages/docs-engine/scripts/check.ts --keep=/tmp/docs-site
```

Then, in that directory, `bun --bun run dev` starts the site, and `bun --bun run build` writes it to
`dist/client`.
