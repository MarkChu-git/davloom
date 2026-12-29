# Writing a page

Add a Markdown file to `content/` and name it in `src/site.ts`.

## Code

```ts title="hello.ts" {1}
export const hello = (name: string) => `Hello, ${name}`;
```

## Tabs

:::tabs
:::tab{title="npm"}
Run `npm run dev`.
:::

:::tab{title="Bun"}
Run `bun run dev`.
:::

:::

## A formula

The area is $\pi r^2$.
