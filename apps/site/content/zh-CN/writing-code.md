---
title: 文件和代码块
description: 文件树展示项目的目录结构，代码块可以带标题、行号、标记行和 diff。两者都写成围栏，所以文件在 GitHub 上依然好读。
---

## 文件树

`files` 容器里的嵌套列表是一棵树。以 `/` 结尾的名字，或者下面还有条目的名字，是文件夹。

```md example
:::files
- apps/
  - api/
  - site/
- packages/
  - core/
- package.json
:::
```

语言写成 `files` 的代码块，会把 `tree` 命令打印出的那几行画成同一棵树：每个名字归到它上方、起点更靠左的最近一个名字下面。

````md example
```files
davloom/
├── apps/
│   ├── api/
│   └── site/
├── packages/
│   └── core/
└── package.json
```
````

## 代码块

语言后面的词决定代码块怎么显示：`title="file.ts"`、`showLineNumbers`、用 `{1,3-5}` 标记行，以及 `wrap`。行尾的注释也能标记这一行：`// [!code highlight]`、`// [!code ++]` 和 `// [!code --]`（后两个会画成 diff）。

````md example
```ts title="greeting.ts" showLineNumbers {2}
const name = "Davloom";
console.log(`Hello, ${name}`);
```
````

````md example
```ts title="greeting.ts"
const name = "Davloom"; // [!code --]
const name = "Loom"; // [!code ++]
```
````

在标记后面加一个数字，就能一次标记好几行：行尾的 `// [!code highlight:3]` 会标记这一行和它后面的两行。如果注释单独占一行，标记的就是它后面的行：注释里没有别的内容时，这一行不会显示；有别的文字时，文字会保留。想把标记原样显示出来，在方括号后面加一个反斜杠：`[\!code highlight]`。

````md example
```ts title="search.ts"
// 构建网站时就缓存好 [!code highlight:2]
export const revalidate = false;
export const { staticGET: GET } = search(source);
```
````

相邻的、且各自写了 `tab` 的代码块会合并成一组选项卡。

````md example
```bash tab="macOS"
brew install rclone
```

```bash tab="Debian"
sudo apt install rclone
```
````

`npm` 围栏会把一条 npm 命令换成 pnpm、Yarn 和 Bun 的对应命令，读者选了哪一个，之后就一直是哪一个。

````md example
```npm
npm install --save-dev vitest
```
````

和 Fumadocs 一样，`package-install` 围栏里只需要写包名。

````md example
```package-install
astro
```
````

`lineNumbers=4` 让行号从 4 开始，适合展示一个较长文件中的片段；`noCopy` 去掉复制代码块的按钮。

````md example
```js title="astro.config.mjs" lineNumbers=4 noCopy
export default defineConfig({
  site: "https://example.com",
});
```
````

在一组选项卡的第一个代码块上写 `tab-group="name"`，读者的选择就会和所有同名的选项卡组共享，比如[编写文档](/docs/writing#tabs)那一页里的 `shell` 选项卡。

````md example
```bash tab="macOS" tab-group="shell"
open -a Terminal
```

```powershell tab="Windows"
Start-Process powershell
```
````
