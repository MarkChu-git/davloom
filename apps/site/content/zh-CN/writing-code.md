# 文件和代码块

文件树展示项目的目录结构，代码块可以带标题、行号、标记行和 diff。两者都写成围栏，所以文件在 GitHub 上依然好读。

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
