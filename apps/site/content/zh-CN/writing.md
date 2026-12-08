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
