# 侧边栏、页面和语言

文档的框架（侧边栏、顶栏、页面上方的路径、页面旁边的小节列表、配色模式和语言）都在一个地方设置：`apps/site/src/site.ts`，用的是文档引擎提供的选项。每个选项在站点打开之前都是关闭的，没有用到它的页面不会因此多加载任何东西。本页介绍本站用到的选项。

## 侧边栏

侧边栏按顺序列出 `site.ts` 里的各个分组。和 Fumadocs 的 `meta.json` 一样，分组里除了页面，还可以放文件夹、分隔标题和链接：

```ts title="apps/site/src/site.ts"
{
  title: "Install and run",
  pages: [
    { slug: "deployment/docker", file: "docs/deployment/docker.md", label: "Docker", description: "…" },
    // A label above the entries after it.
    { separator: "For maintainers" },
    { slug: "deployment/release", file: "docs/deployment/release.md", label: "Releases and rollback", description: "…" },
    // A link to another site opens in a new tab, marked with an icon.
    { label: "Source code on GitHub", href: "https://github.com/MarkChu-git/davloom", icon: "github" },
  ],
}
```

文件夹有自己的标题和条目；设置了 `index` 时，点击文件夹标题会打开这个页面。本站侧边栏里的“编写文档”就是一个文件夹：在它外面的页面上它是收起的，在它里面的页面上它是展开的。

```ts
{
  title: "Writing the docs",
  icon: "pen",
  index: { slug: "writing", file: "apps/site/content/writing.md", label: "Writing the docs", description: "…" },
  pages: [/* the guides in the folder */],
}
```

| 选项                       | 作用                                                                     |
| -------------------------- | ------------------------------------------------------------------------ |
| `collapsible`              | 读者能否收起这个文件夹。文件夹默认可以收起；分组默认不能，除非明确设置。 |
| `defaultOpen`              | 文件夹一开始是否展开。默认在它包含当前页面时展开。                       |
| `sidebar.defaultOpenLevel` | 页面加载时展开到这一层的所有文件夹，分组算第 1 层。                      |
| `icon`                     | 显示在页面、文件夹或链接前面的图标名称。站点为每个名称提供对应的图标。   |

每页末尾的“上一页”和“下一页”按侧边栏的顺序排列：先是文件夹的首页，然后是文件夹里的条目。每张卡片在标题下面显示该页的一句话说明。

## 配色模式

顶栏里的按钮在浅色和深色之间切换。侧边栏末尾的控件还多一个“跟随设备”选项：读者选过浅色或深色之后，可以用它重新跟随设备的设置。站点可以用 `mode: "light-dark"` 或 `mode: "light-dark-system"` 选择其中一种控件，用 `transition` 让页面在两种配色之间渐变，还可以用 `hotKey` 设置一个切换配色的按键。

## 顶栏和页面

| 选项                              | 作用                                                                                                          |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `links[].active`                  | 顶栏链接何时高亮：只在它自己的地址（`url`），在它下面的所有页面也高亮（`nested-url`），或从不高亮（`none`）。 |
| `links[].on`                      | 链接显示在哪里：顶栏（`nav`）、手机的菜单（`menu`），或两处都显示（`all`）。                                  |
| `links[].external`                | 在新标签页中打开链接，并显示说明这一点的图标。指向其他网站的链接默认如此。                                    |
| `search.enabled`、`search.hotKey` | 隐藏搜索，或者更改打开搜索的按键（默认是 ⌘K 或 Ctrl+K，以及 `/`）。                                           |
| `tableOfContent`                  | 隐藏页面旁边的小节列表，或者在它上方、下方添加内容。没有小节的页面会说明这一点。                              |
| `full`                            | 让页面占满整个宽度，这时小节列表会折叠在正文上方。                                                            |
| 路径选项                          | 页面上方的路径会列出页面所在的分组和文件夹。路径里的文件夹链接到它的首页。                                    |

## 不存在的页面

访问没有页面的地址时，会显示“找不到这个页面”。页面加载后，它会列出地址或名称与输入的地址相近的页面，所以输入 `/docs/dockr` 的读者会看到 Docker 页面的链接。

## 语言

站点的每种语言都可以设置书写方向（阿拉伯语或希伯来语用 `dir: "rtl"`）。某个页面在一种语言里还没有翻译时，会用后备语言显示（默认是英文，站点也可以指定其他语言），而不会让构建失败；设置 `fallback: null` 则会让缺少翻译重新成为错误。本站的每个页面都已翻译，所以不会出现这种页面。
