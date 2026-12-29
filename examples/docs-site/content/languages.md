# More languages

The first language has the plain addresses, such as `/docs`. Each other one has its own, such as
`/de/docs`, and the top bar shows a menu to change between them. A reader's choice is kept.

## Add a language

:::steps
### List it

In `src/site.ts`, add its tag to `Locale` and an entry to `list`:

```ts title="src/site.ts"
export type Locale = "en" | "de";
```

```ts title="src/site.ts"
list: [
  { tag: "en", segment: "", name: "English", ogLocale: "en_US" },
  { tag: "de", segment: "de", name: "Deutsch", ogLocale: "de_DE" },
],
```

`segment` is the start of its addresses, and `name` is what the language calls itself. A language that
is written from right to left also has `dir: "rtl"`.

### Translate the site's own words

`src/words.ts` needs the words in each language. The type check names what is missing.

```ts title="src/words.ts"
const de: typeof en = {
  documentation: "Dokumentation",
  trail: "Wo diese Seite ist",
  edit: "Diese Seite bearbeiten",
  home: "Eine Dokumentation aus Markdown-Dateien und einem OpenAPI-Dokument.",
  read: "Dokumentation lesen",
  missing: "Diese Seite gibt es nicht.",
};

export const WORDS: Readonly<Record<Locale, typeof en>> = { en, de };
```

### Translate a page

Put the translation at the same path below `content/` and the tag: `content/start.md` in German is
`content/de/start.md`. Its name in the sidebar goes into `src/site.ts`:

```ts title="src/site.ts"
translations: {
  de: {
    groups: { Start: "Anfang" },
    pages: {
      "content/start.md": {
        label: "Eine Site anlegen",
        description: "Diese Site kopieren, anpassen und starten.",
      },
    },
  },
},
```
:::

A link in a translation is written as in the first language, `pages.md` and not `../pages.md`. It leads
to the page in the language being read.

You need not translate every page before you publish. A page with no translation shows its text in the
first language, with a note above it that says so.

## The engine's own words

The engine has the words of what it draws, such as **Copy** and **Search**, in English and in
Simplified Chinese. For any other language they are in English until you give your own to
`DocsEngineProvider` in `src/Frame.tsx`, by the language they are in:

```ts title="src/words.ts"
import type { EngineMessageKey } from "@davloom/docs-engine/messages";

export const MESSAGES: Partial<Record<Locale, Partial<Record<EngineMessageKey, string>>>> = {
  de: { "nav.menu": "Menü" },
};
```

```tsx title="src/Frame.tsx"
// In place of the line that imports WORDS alone.
import { MESSAGES, WORDS } from "./words";

<DocsEngineProvider locale={locale} messages={MESSAGES[locale]}>
```

A text you leave out is in English, or in Chinese for `zh-CN`, which the engine has too. The package lists every text, with the English, as `en` in
`@davloom/docs-engine/messages`.
