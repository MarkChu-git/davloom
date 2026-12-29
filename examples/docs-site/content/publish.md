# Publish the site

```bash
bun --bun run build
```

This writes the whole site to `dist/client`: an HTML file for each page, its scripts and styles, and the
files below. Nothing has to run on a server.

## Put it on a host

Give the host the directory `dist/client`. The host has to answer `/docs/start` with the file
`docs/start.html`, which most hosts of static files do by themselves:

:::tabs
:::tab{title="Cloudflare"}
Write this file, then run `bunx wrangler deploy`.

```jsonc title="wrangler.jsonc"
{
  "name": "acme-docs",
  "compatibility_date": "2026-11-01",
  "assets": { "directory": "dist/client" },
}
```
:::

:::tab{title="nginx"}
```nginx
server {
  root /srv/docs;
  location / {
    try_files $uri $uri.html $uri/index.html =404;
  }
}
```
:::

:::

## Files for search engines and assistants

| File            | Who reads it                                                                      |
| --------------- | --------------------------------------------------------------------------------- |
| `sitemap.xml`   | Search engines: every page, in each language.                                     |
| `robots.txt`    | Search engines: that they may read the site, and where the sitemap is.            |
| `llms.txt`      | Assistants: the pages with a line on each.                                        |
| `llms-full.txt` | Assistants: the text of every page in one file.                                   |
| `docs/start.md` | Anyone: the Markdown of a page, at the address of the page with `.md` at its end. |

They use the `origin` of `src/site.ts`, so set it to the address of the site before you publish.
