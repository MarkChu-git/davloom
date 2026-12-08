# 编写文档

本站的每一页都是一个 Markdown 文件。除了普通 Markdown（含 GitHub 的表格、任务列表和删除线），页面还可以使用下面这些块。每一种的写法都保证文件在 GitHub 上依然好读：它们是代码围栏、GitHub 提示块，或者 `:::` 容器，后者在 GitHub 上显示为普通文字。

## 提示块

可以写 GitHub 提示块（GitHub 也会渲染它），也可以写以类型命名的容器。类型有 `note`、`info`、`tip`、`important`、`warning`、`danger` 和 `success`，`title` 用来替换提示框的标题。

```md example
> [!TIP]
> GitHub 提示块在这里会变成提示框。

:::warning{title="删除之前"}
容器里可以写 **Markdown**。
:::
```

## 卡片

`cards` 容器里的链接列表会变成卡片网格。链接后面、破折号之后的文字是标题下面的一行说明。

```md example
:::cards
- [快速开始](quickstart.md) — 部署 Davloom 并登录。
- [连接客户端](connect.md) — 把它挂载到 Finder、资源管理器或 rclone。
:::
```

## 选项卡

在 `tabs` 容器里为每个选项卡放一个 `tab` 容器。读者的选择会被记住：`group` 相同的选项卡（没有时，则看标题是否相同）此后都会默认打开所选的那一个，本页和之后的页面都一样。

```md example
:::tabs{group=shell}
:::tab{title="macOS"}
打开**终端**。
:::

:::tab{title="Windows"}
打开 **PowerShell**。
:::

:::
```

## 步骤

`steps` 容器里的每个 `###` 标题是一个步骤，带有编号，并用一条线连到下一步。

```md example
:::steps
### 安装

运行安装程序。

### 登录

打开控制台。
:::
```

## 折叠面板

`accordions` 容器里放 `accordion` 容器，它们可以展开和收起。加上 `open` 让某一项默认展开；给外层加上 `type=single`，则同一时间只展开一项。

```md example
:::accordions
:::accordion{title="免费吗？" open}
免费，运行在 Workers 免费套餐上。
:::

:::accordion{title="需要 Node 吗？"}
不需要。它运行在 Bun 和 workerd 上。
:::

:::
```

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

## 图表

`dot` 围栏里写 Graphviz 的 DOT 语言描述的图，页面构建时就画成 SVG，所以它在页面的 HTML 里，跟随亮色和暗色，也不需要脚本。它支持 `rankdir`、分组（`subgraph cluster_…`）、`box`、`ellipse`、`diamond`、`cylinder` 和 `plaintext` 几种形状、虚线、连线标签、颜色 `accent`、`success`、`warning`、`danger` 和 `muted`，以及用 `URL` 把节点变成链接。

````md example
```dot
digraph {
  rankdir=LR
  client [label="Client", shape=ellipse]
  subgraph cluster_server {
    label="Davloom"
    api [label="API", color=accent]
    store [label="Storage", shape=cylinder]
  }
  client -> api [label="WebDAV"]
  api -> store
}
```
````

## 数学公式

美元符号之间的文字是 LaTeX 语法的公式，与 Fumadocs 一样由 [KaTeX](https://katex.org) 排版。单独占行的两个美元符号构成公式块，`math` 代码块也一样。KaTeX 的样式和字体只在有公式的页面加载。

````md example
欧拉恒等式是 $e^{i\pi} + 1 = 0$。

$$
\int_0^\infty e^{-x^2}\,dx = \frac{\sqrt{\pi}}{2}
$$

```math
\sum_{k=1}^{n} k = \frac{n(n+1)}{2}
```
````

## 内容目录

`toc` 容器会把本页的标题列成一个可展开收起的目录框。

```md example
:::toc
:::
```
