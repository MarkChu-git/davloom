# 编写文档

本站的每一页都是一个 Markdown 文件。除了普通 Markdown（含 GitHub 的表格、任务列表和删除线），页面还可以使用下面这些块，以及[文件和代码块](/docs/writing/code)、[图表和数学公式](/docs/writing/diagrams)两页里的块。每一种的写法都保证文件在 GitHub 上依然好读：它们是代码围栏、GitHub 提示块，或者 `:::` 容器，后者在 GitHub 上显示为普通文字。

## 提示块

可以写 GitHub 提示块（GitHub 也会渲染它），也可以写以类型命名的容器。类型有 `note`、`info`、`tip`、`important`、`warning`、`danger` 和 `success`，`title` 用来替换提示框的标题。

```md example
> [!TIP]
> GitHub 提示块在这里会变成提示框。

:::warning{title="删除之前"}
容器里可以写 **Markdown**。
:::
```

标题也可以像 Docusaurus 那样用方括号写在类型名后面。Fumadocs 给这些类型起的名字同样可用：`warn` 等于 `warning`，`error` 等于 `danger`，`idea` 等于 `tip`。

```md example
:::warn[从 Fumadocs 搬过来的页面]
提示块原样保留即可。
:::
```

## 卡片

`cards` 容器里的链接列表会变成卡片网格。链接后面、破折号之后的文字是标题下面的一行说明。

```md example
:::cards
- [部署指南](quickstart.md) — 部署 Davloom 并创建账户。
- [连接你的设备](connect.md) — 把它当作网络磁盘接入 Finder、资源管理器或 rclone。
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

`steps` 容器里的每个标题是一个步骤，带有编号，并用一条线连到下一步。容器里级别最高的标题才算步骤，通常是 `###`；步骤下面更小一级的标题留在这一步里。

```md example
:::steps
### 安装

运行安装程序。

### 登录

打开控制台。
:::
```

和 Fumadocs 一样，标题本身也能当作步骤，不需要容器：在标题末尾写上 `[step]`，或者在标题开头写上数字和点。同一级别、接连出现的步骤标题组成一组步骤，遇到更高一级的标题，或者同一级别但不是步骤的标题时结束。这个标记和开头的数字都不会显示出来，步骤会按顺序自动编号。网站在构建时读取步骤标题，所以 Markdown 示例的预览里它们只是普通标题。

```md
### `bun install` [step]

### 2. `bun run build`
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

## 标题

每个标题都会按照自己的文字得到一个锚点，规则和 GitHub、Fumadocs 一样：转成小写，去掉标点，空格换成连字符，并保留标题本身的语言，所以中文标题“安装”的锚点就是“#安装”。以前写下的旧锚点（例如 `#section-2`）仍然能找到对应的标题。在标题末尾加上下面三种标记，可以改变它的处理方式：

- `[#anchor]` 用你指定的锚点。
- `[!toc]` 让它不出现在页面旁边的章节列表里。
- `[toc]` 让它只出现在那个列表里，用于由组件绘制的标题。

### 自己指定锚点的标题 [#own-anchor]

这个标题以 `[#own-anchor]` 结尾，所以指向它的链接以 `#own-anchor` 结尾。

### 不出现在章节列表里的标题 [!toc]

这个标题以 `[!toc]` 结尾：它有锚点，但页面旁边的章节列表会跳过它。

## 引用其他文件的内容

写一行 `::include[path]`，这一行就会被替换成该路径上的文件：Markdown 文件会成为页面的一部分，其他文件会变成代码块。路径从当前页面所在的文件夹算起。在路径后面加上 `#name` 只取其中一部分：锚点为该名称的标题下面的文字、`:::section{#name}` 容器，或者代码文件里 `#region name` 和 `#endregion` 之间的行。`lang=` 和 `meta=` 设置代码块的语言和语言后面的内容。引用只能读取本仓库里的文件：路径一旦指向仓库之外，或者指向的不是普通文件，构建就会停止，并在错误信息里指出是哪个页面。`.md` 文件被引用进 `.mdx` 页面后仍按 Markdown 显示：其中的花括号和标签会原样显示为文字，和它在自己页面上一样。如果做不到这一点，比如公式里带有花括号，构建就会停止，并指出是哪个页面、哪个文件的哪一行。

```md
::include[./_includes/shared-note.md]

::include[./_includes/setup.sh#install]{meta='title="setup.sh"'}
```

本页里写着的这两行，显示出来是这样：

::include[./_includes/shared-note.md]

::include[./_includes/setup.sh#install]{meta='title="setup.sh"'}

## 前置元数据

页面可以像 Fumadocs 的页面那样，以夹在两行 `---` 之间的 `title` 和 `description` 开头，它们会成为页面的标题和标题下面的那行说明。页面里如果已经有自己的一级标题，就保留那个标题。[文件和代码块](/docs/writing/code)这一页就是这样开头的。

```md
---
title: Files and code blocks
description: A file tree shows the layout of a project.
---
```
