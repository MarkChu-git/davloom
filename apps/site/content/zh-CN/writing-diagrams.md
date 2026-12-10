# 图表和数学公式

图表和公式在页面构建时绘制，所以它们已经在页面的 HTML 里。本页还演示了内容目录块。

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

## Mermaid 图表

`mermaid` 围栏里写 [Mermaid](https://mermaid.js.org) 语法的图：流程图、时序图、类图、状态图、实体关系图、甘特图、饼图，以及 Mermaid 能画的其他图。页面构建时由 Mermaid 画成 SVG，所以它和 `dot` 图一样在页面的 HTML 里，并跟随亮色和暗色。只有构建没能画出某张图时，页面才会在浏览器里加载 Mermaid。`accTitle:` 一行为屏幕阅读器给图起名，`accDescr:` 一行描述这张图；读者也可以在图下方展开它的文字。

````md example
```mermaid
flowchart LR
  accTitle: WebDAV 请求如何得到响应
  accDescr: 客户端把请求发给 Worker，Worker 检查密钥，然后在存储中读写文件，或者返回 401。
  client([WebDAV 客户端]) -->|PROPFIND、GET、PUT| worker[Worker]
  worker --> check{密钥有效？}
  check -->|是| storage[(存储)]
  check -->|否| denied[401 未授权]
```
````

时序图按先后顺序展示谁向谁发送了什么：

````md example
```mermaid
sequenceDiagram
  accTitle: 文件如何上传
  accDescr: 客户端向 Worker 发送 PUT，Worker 把文件存入存储，然后返回 201 Created。
  participant C as WebDAV 客户端
  participant W as Worker
  participant S as 存储
  C->>W: PUT /dav/notes.txt
  W->>S: 保存文件
  S-->>W: 已保存
  W-->>C: 201 Created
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
