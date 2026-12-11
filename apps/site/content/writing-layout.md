# Sidebar, pages and languages

The documentation's frame (the sidebar, the top bar, the trail above a page, the list of sections beside it, the color mode and the languages) is set up in one place, `apps/site/src/site.ts`, with the options of the docs engine. Each option is off until a site turns it on, and costs nothing on a page that does not use it. This page shows the ones this site uses.

## The sidebar

The sidebar lists the groups of `site.ts` in order. Besides pages, a group can hold folders, separators and links, as a Fumadocs `meta.json` can:

```ts title="apps/site/src/site.ts"
{
  title: "Install and run",
  pages: [
    { slug: "deployment/docker", file: "docs/deployment/docker.md", label: "Docker", description: "…" },
    // A label above the entries after it.
    { separator: "For maintainers" },
    { slug: "deployment/release", file: "docs/deployment/release.md", label: "Releases and rollback", description: "…" },
    // A link to another site opens in a new tab, marked with an icon.
    { label: "Source code on GitHub", href: "https://github.com/MarkChu-git/davloom", icon: "github" },
  ],
}
```

A folder has a title, its own entries and, with `index`, a page that its title opens. The **Writing the docs** folder of this sidebar is one: it is closed on the pages outside it and open on the pages inside it.

```ts
{
  title: "Writing the docs",
  icon: "pen",
  index: { slug: "writing", file: "apps/site/content/writing.md", label: "Writing the docs", description: "…" },
  pages: [/* the guides in the folder */],
}
```

| Option                     | What it does                                                                                             |
| -------------------------- | -------------------------------------------------------------------------------------------------------- |
| `collapsible`              | Whether a reader can close the folder. A folder can by default; a group cannot unless it says so.        |
| `defaultOpen`              | Whether the folder starts open. By default it starts open when it holds the page being read.             |
| `sidebar.defaultOpenLevel` | Opens every folder down to this depth when the page loads, counting a group as 1.                        |
| `icon`                     | The name of an icon before a page, a folder or a link. The site gives the engine the icon for each name. |

The page before and the page after, at the end of each page, follow the sidebar: a folder's index page comes first, then its entries. Each card shows the page's description under its label.

## The color mode

The button in the top bar switches between light and dark. The control at the end of the sidebar also offers **Same as device**, which follows the device's setting again after a reader chose light or dark. A site picks either control with `mode: "light-dark"` or `mode: "light-dark-system"`, can fade the page from one mode to the other with `transition`, and can set a key that switches the mode with `hotKey`.

## The top bar and the page

| Option                            | What it does                                                                                                                    |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `links[].active`                  | When a link of the top bar is marked: at its own address (`url`), on every page below it too (`nested-url`), or never (`none`). |
| `links[].on`                      | Where a link shows: in the top bar (`nav`), in the menu of a phone (`menu`), or both (`all`).                                   |
| `links[].external`                | Opens the link in a new tab, with an icon that says so. A link to another site does this by default.                            |
| `search.enabled`, `search.hotKey` | Hide the search, or change the keys that open it (⌘K or Ctrl+K and `/` by default).                                             |
| `tableOfContent`                  | Hide the list of sections beside a page, or add something above or below it. A page with no sections says so.                   |
| `full`                            | Lets a page use the whole width; its list of sections then folds above the text.                                                |
| Trail options                     | The trail above a page names the group and the folders the page is in. A folder in it links to its index page.                  |

## Pages that do not exist

An address with no page shows the not-found page. Once it has loaded, it lists the pages whose address or name is close to the address that was typed, so a reader who typed `/docs/dockr` is offered the Docker page.

## Languages

Each language of the site can set the direction it is written in (`dir: "rtl"` for Arabic or Hebrew). A page that has no translation in a language is shown in the fallback language, English unless the site names another, instead of failing the build; `fallback: null` makes a missing translation an error again. Every page of this site is translated, so it shows no such page.
