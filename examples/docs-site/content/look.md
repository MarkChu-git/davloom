# Colors, logo and layout

## Colors and fonts

The site is drawn with [Astryx](https://www.npmjs.com/package/@astryxdesign/core), and its look comes
from a theme. This site uses `@astryxdesign/theme-neutral`. To use another one, install it at the
version that `@astryxdesign/core` has in `package.json`, and change its name in two places: the third
line of `src/styles.css`, and the theme in `src/routes/__root.tsx`.

```css title="src/styles.css"
@import "@astryxdesign/core/reset.css";
@import "@astryxdesign/core/astryx.css";
@import "@astryxdesign/theme-neutral/theme.css";
@import "@davloom/docs-engine/styles.css";
```

Keep the order: the theme changes what the lines above it set.

## The top bar

`DocsShell` in `src/Frame.tsx` draws the top bar and the sidebar. Give it a logo, links and buttons of
your own:

```tsx title="src/Frame.tsx"
<DocsShell
  brand={{ name: site.name, href: withLocale("/", locale), logo: <img src="/logo.svg" alt="" /> }}
  links={[{ label: "Blog", href: "https://acme.example/blog" }]}
>
```

A file such as `logo.svg` goes into a directory `public/`, which is served as it is.

| Option        | What it changes                                                                    |
| ------------- | ---------------------------------------------------------------------------------- |
| `search`      | `{ enabled: false }` hides the search. `hotKey` changes the keys that open it.     |
| `themeSwitch` | `{ enabled: false }` hides the button for light and dark. `hotKey` gives it a key. |
| `actions`     | Buttons at the end of the top bar.                                                 |

## A page

`DocPage` in `src/Page.tsx` draws a page. What it can leave out or change:

| Option           | What it changes                                                               |
| ---------------- | ----------------------------------------------------------------------------- |
| `actions`        | The buttons that copy the page as Markdown or open it in an assistant.        |
| `links`          | The links under the text, such as **Edit this page**.                         |
| `updated`        | The date the page last changed, shown under the text.                         |
| `tableOfContent` | `{ enabled: false }` hides the list of sections beside the page.              |
| `full`           | Lets the page use the whole width. Its list of sections folds above the text. |

## The picture of a shared link

To show a picture when someone shares a link to the site, put it in `public/` and name it in
`src/site.ts`:

```ts title="src/site.ts"
shareImage: { path: "/share.png", width: 1200, height: 630 },
```
