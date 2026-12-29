# Pages and the sidebar

## Add a page

Write a Markdown file in `content/`. Its first heading is the title of the page:

```md title="content/install.md"
# Install the app

Download the installer and open it.
```

Then list it in a group of `src/site.ts`:

```ts title="src/site.ts"
{
  slug: "install",
  file: "content/install.md",
  label: "Install",
  description: "Download the app and open it for the first time.",
}
```

- `slug` is the address below `/docs`: this page is `/docs/install`. The page with an empty `slug` is
  the first one, at `/docs`.
- `label` is its name in the sidebar and in the search.
- `description` is a sentence for search engines and for the cards that lead to the page.

A file that is not listed has no page. Two pages with one `slug` or one file stop the build with a
message that names them.

## Order the sidebar

The sidebar follows `groups` in `src/site.ts`: the groups in their order, and the pages of each in
theirs. The links to the previous and the next page follow the same order. Besides pages, a group
can hold folders, headings and links:

```ts title="src/site.ts"
{
  title: "Guides",
  pages: [
    { slug: "install", file: "content/install.md", label: "Install", description: "…" },
    // A heading above the entries after it.
    { separator: "For administrators" },
    // A folder, which a reader opens and closes.
    {
      title: "Accounts",
      pages: [
        { slug: "accounts/add", file: "content/accounts/add.md", label: "Add", description: "…" },
      ],
    },
    // A link. One to another site opens in a new tab.
    { label: "Source code", href: "https://github.com/acme/app" },
  ],
}
```

A folder starts open when it holds the page being read. `defaultOpen: true` starts it open on every
page, `collapsible: false` keeps it open, and `index` gives its title a page of its own.

## Link to another page

Link to the file, as you would for a reader of the repository. The engine turns it into the address
of the page, in the language being read:

```md
Read [how to install the app](install.md#update-the-app) first.
```

The part after `#` is the heading in lower case, with a hyphen for each space and no punctuation. To
choose it yourself, end the heading with it: `## Update the app [#update]`. A link to an address of
the site, such as `/api/add-pet`, works too.
