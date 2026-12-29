/**
 * The words the engine's own blocks and page chrome show a reader: the title of a callout, the
 * label of the button that copies a code block, the name of a diagram, the labels of the top bar,
 * the search and the buttons of a page. A host may replace any of them through
 * `DocsEngineProvider` and gives the engine its language the same way.
 *
 * Braces hold a placeholder, such as `{date}`. The Chinese is written as the rest of Davloom
 * writes it: natural Chinese, with full-width punctuation next to Chinese.
 */
export const en = {
  "callout.note": "Note",
  "callout.info": "Info",
  "callout.tip": "Tip",
  "callout.important": "Important",
  "callout.warning": "Warning",
  "callout.danger": "Danger",
  "callout.success": "Success",
  "code.copy": "Copy code",
  "code.copied": "Copied to clipboard",
  "diagram.name": "Diagram",
  "diagram.failed": "This diagram could not be drawn. Correct this in its text:",
  "mermaid.loading":
    "This diagram is being drawn in your browser. If it does not appear, open its text below.",
  "mermaid.failed":
    "This diagram could not be drawn. Mermaid reported the mistake below; correct it in the diagram's text.",
  "mermaid.unavailable":
    "This diagram could not be drawn because Mermaid did not load. Check your connection and reload the page, or read the diagram's text below.",
  "mermaid.source": "Show this diagram as text (Mermaid source)",
  "doc.anchor": "Link to this section",
  "doc.example.markdown": "Markdown source",
  "doc.example.preview": "Result",
  "doc.onThisPage": "Sections on this page",
  "nav.menu": "Menu",
  "nav.site": "Main pages",
  "nav.open": "Open menu",
  "nav.close": "Close menu",
  "theme.toggle": "Switch between light and dark mode",
  "theme.choose": "Color mode",
  "theme.light": "Light",
  "theme.dark": "Dark",
  "theme.system": "Same as device",
  "nav.newTab": "opens in a new tab",
  "language.label": "Change language",
  "search.trigger": "Search docs",
  "search.dialog": "Search the documentation and the API reference",
  "search.placeholder": "Type to search the docs and API reference…",
  "search.empty": "No results. Try a different or shorter word.",
  "doc.lastUpdated": "Last updated {date}",
  "doc.noSections": "This page has no sections.",
  "doc.untranslated":
    "This page has not been translated into {language} yet, so it is shown in {fallback}.",
  "notFound.title": "Page not found",
  "notFound.body":
    "The page you are looking for may have been removed or renamed, or the address may have a typo. Check the address, or start again from the home page.",
  "notFound.suggestions": "Pages with a similar address",
  "doc.breadcrumb": "You are here",
  "doc.actions": "Page actions",
  "doc.copyMarkdown": "Copy page as Markdown",
  "doc.copied": "Copied to clipboard",
  "doc.viewMarkdown": "View page as Markdown",
  "doc.openIn": "Ask AI or view source",
  "doc.askAi": "Ask AI about this page",
  "doc.openClaude": "Ask Claude about this page",
  "doc.openChatGPT": "Ask ChatGPT about this page",
  "doc.linksFailed":
    "The menu did not load completely. These links still work; close and reopen the menu to try again.",
  "pager.previous": "Previous",
  "pager.next": "Next",
  "pager.link": "{direction}: {label}",
  "ref.required": "required",
  "ref.oneOf": "One of:",
  "ref.fieldLink": "Link to the field {name}",
  "ref.pathParameters": "Path parameters",
  "ref.queryParameters": "Query parameters",
  "ref.headerParameters": "Header parameters",
  "ref.cookieParameters": "Cookie parameters",
  "ref.requestBody": "Request body",
  "ref.bodyAsJson": "JSON body of type {type}",
  "ref.bodyOther": "Body of type {type}",
  "ref.responses": "Responses",
  "ref.response": "Example response ({status})",
  "ref.request": "Example request",
  "ref.answerFields": "Fields of the answer ({status})",
  "ref.refusalBody": "Body of a refusal",
  "ref.refusalBodyOf": "Body of a refusal ({status})",
  "ref.copyBodyType": "Copy the request body's TypeScript type",
  "ref.copyResponseType": "Copy the response's TypeScript type",
  "ref.typeCopied": "TypeScript type copied",
  "ref.deprecated":
    "Deprecated: this operation may be removed in a later version of the API, so do not use it in new code.",
  "ref.public": "No key or sign-in needed.",
  "ref.access.header": "Send your API key in the header `{name}`.",
  "ref.access.query": "Send your API key in the query parameter `{name}`.",
  "ref.access.cookie": "Send the cookie `{name}`, which holds your API key or your session.",
  "ref.access.cookieSecure":
    "Send the cookie `{name}`, which holds your API key or your session. On an `https://` address its name is `{secure}`.",
  "ref.access.token": "Send your access token in the header `{name}`, after the word `{word}`.",
  "ref.access.basic": "Send your user name and password with HTTP basic authentication.",
  "ref.access.other":
    "This operation needs the access method `{name}`. The API's own instructions explain how to use it.",
  "ref.variables": "The examples read {names} from environment variables, so set those first.",
  "graph.title": "Links between pages",
  "graph.intro":
    "Each dot is a page of the documentation and each line is a link from one page to another. Point at a dot, or press Tab to reach the map and move with the arrow keys, to light up that page's links; click it or press Enter to open the page. Below the map, every page is listed with the pages it links to and the pages that link to it.",
  "graph.chart": "Map of the links between the pages of the documentation",
  "graph.chartHelp":
    "Each dot is a page and each line is a link between two pages. Move between pages with the arrow keys and press Enter to open one.",
  "graph.loading": "The map is drawn by your browser. Every link it shows is also listed below.",
  "graph.failed":
    "The map could not be loaded. Every link it would show is listed below; reload the page to try again.",
  "graph.hint": "Point at a dot, or reach it with the keyboard, to see that page's links.",
  "graph.focused":
    "{label}. Pages it links to: {outgoing}. Pages that link to it: {incoming}. Click it or press Enter to open it.",
  "graph.pageLinks": "Links to and from this page",
  "graph.outgoing": "Pages this page links to",
  "graph.outgoingNone": "This page links to no other page.",
  "graph.incoming": "Pages that link to this page",
  "graph.incomingNone": "No other page links to this page.",
  "graph.seeAll": "See how all the pages link to each other",
  "graph.allPages": "Every page and its links",
} as const;

/** A key of the engine's messages. */
export type EngineMessageKey = keyof typeof en;

/** The engine's messages in one language: every key, with a text. */
export type EngineMessages = Readonly<Record<EngineMessageKey, string>>;

/** The words of one language, as the engine's blocks ask for them. */
export interface EngineTranslator {
  /** The language the blocks are in: the one the host gave `DocsEngineProvider`. */
  readonly locale: string;
  /** A message, with each `{name}` in it replaced by the value of that name. */
  (key: EngineMessageKey, values?: Readonly<Record<string, string | number>>): string;
}

/** The same keys in Simplified Chinese. */
export const zhCN: EngineMessages = {
  "callout.note": "注意",
  "callout.info": "说明",
  "callout.tip": "提示",
  "callout.important": "重要",
  "callout.warning": "警告",
  "callout.danger": "危险",
  "callout.success": "成功",
  "code.copy": "复制代码",
  "code.copied": "已复制到剪贴板",
  "diagram.name": "图表",
  "diagram.failed": "无法绘制这张图。请在图的文字中改正这一处：",
  "mermaid.loading": "正在浏览器中绘制这张图。如果图没有出现，请展开下方的文字。",
  "mermaid.failed": "无法绘制这张图。Mermaid 指出的错误如下，请在图的文字中改正。",
  "mermaid.unavailable":
    "Mermaid 没有加载，所以无法绘制这张图。请检查网络后重新加载页面，或展开下方的文字查看。",
  "mermaid.source": "以文字查看这张图（Mermaid 源码）",
  "doc.anchor": "链接到本节",
  "doc.example.markdown": "Markdown 源码",
  "doc.example.preview": "效果",
  "doc.onThisPage": "本页小节",
  "nav.menu": "菜单",
  "nav.site": "主要页面",
  "nav.open": "打开菜单",
  "nav.close": "关闭菜单",
  "theme.toggle": "切换浅色或深色模式",
  "theme.choose": "配色模式",
  "theme.light": "浅色",
  "theme.dark": "深色",
  "theme.system": "跟随设备",
  "nav.newTab": "在新标签页中打开",
  "language.label": "切换语言",
  "search.trigger": "搜索文档",
  "search.dialog": "搜索文档和 API 参考",
  "search.placeholder": "输入关键词，搜索文档和 API 参考……",
  "search.empty": "没有找到结果。请换个词，或者少输几个字。",
  "doc.lastUpdated": "最后更新于 {date}",
  "doc.noSections": "本页没有分节。",
  "doc.untranslated": "本页还没有{language}版本，下面显示的是{fallback}原文。",
  "notFound.title": "找不到这个页面",
  "notFound.body":
    "你要找的页面可能已被删除或改名，也可能是地址输错了。请检查地址，或回到首页重新开始。",
  "notFound.suggestions": "地址相近的页面",
  "doc.breadcrumb": "当前位置",
  "doc.actions": "页面操作",
  "doc.copyMarkdown": "复制本页 Markdown",
  "doc.copied": "已复制到剪贴板",
  "doc.viewMarkdown": "查看本页 Markdown 源码",
  "doc.openIn": "询问 AI 或查看源码",
  "doc.askAi": "向 AI 询问本页",
  "doc.openClaude": "向 Claude 询问本页",
  "doc.openChatGPT": "向 ChatGPT 询问本页",
  "doc.linksFailed": "菜单没有完整加载。下面的链接仍然可用；关闭后重新打开菜单可以再试一次。",
  "pager.previous": "上一页",
  "pager.next": "下一页",
  "pager.link": "{direction}：{label}",
  "ref.required": "必填",
  "ref.oneOf": "可取值：",
  "ref.fieldLink": "链接到字段 {name}",
  "ref.pathParameters": "路径参数",
  "ref.queryParameters": "查询参数",
  "ref.headerParameters": "请求头参数",
  "ref.cookieParameters": "Cookie 参数",
  "ref.requestBody": "请求体",
  "ref.bodyAsJson": "JSON 格式，类型为 {type}",
  "ref.bodyOther": "请求体类型为 {type}",
  "ref.responses": "响应",
  "ref.response": "响应示例（{status}）",
  "ref.request": "请求示例",
  "ref.answerFields": "响应字段（{status}）",
  "ref.refusalBody": "请求被拒绝时返回的内容",
  "ref.refusalBodyOf": "请求被拒绝时返回的内容（{status}）",
  "ref.copyBodyType": "复制请求体的 TypeScript 类型",
  "ref.copyResponseType": "复制响应的 TypeScript 类型",
  "ref.typeCopied": "已复制 TypeScript 类型",
  "ref.deprecated": "已弃用：API 的后续版本可能会移除这个操作，请不要在新代码中使用。",
  "ref.public": "无需密钥，也无需登录。",
  "ref.access.header": "请在请求头 `{name}` 中带上你的 API 密钥。",
  "ref.access.query": "请在查询参数 `{name}` 中带上你的 API 密钥。",
  "ref.access.cookie": "请带上名为 `{name}` 的 Cookie，其中是你的 API 密钥或会话。",
  "ref.access.cookieSecure":
    "请带上名为 `{name}` 的 Cookie，其中是你的 API 密钥或会话。地址以 `https://` 开头时，它的名字是 `{secure}`。",
  "ref.access.token": "请在请求头 `{name}` 中带上你的访问令牌，写在 `{word}` 之后。",
  "ref.access.basic": "请用 HTTP 基本身份验证发送你的用户名和密码。",
  "ref.access.other": "这个操作需要通过 `{name}` 验证身份，具体用法请查看这套 API 自己的说明。",
  "ref.variables": "示例会从环境变量读取 {names}，运行前请先设置好。",
  "graph.title": "页面之间的链接",
  "graph.intro":
    "图中每个圆点是文档的一个页面，每条线表示一个页面链接到另一个页面。将指针移到圆点上，或按 Tab 键进入关系图后用方向键移动，即可突出显示该页面的链接；点击圆点或按 Enter 键即可打开该页面。关系图下方列出了每个页面链接到的页面，以及链接到它的页面。",
  "graph.chart": "文档各页面之间的链接关系图",
  "graph.chartHelp":
    "每个圆点是一个页面，每条线表示两个页面之间有链接。用方向键在页面之间移动，按 Enter 键打开页面。",
  "graph.loading": "关系图由浏览器绘制。图中的每条链接也都列在下方。",
  "graph.failed": "关系图未能加载。图中的所有链接都列在下方；重新加载页面可以再试一次。",
  "graph.hint": "将指针移到圆点上，或用键盘选中圆点，即可查看该页面的链接。",
  "graph.focused":
    "{label}：链接到 {outgoing} 个页面，有 {incoming} 个页面链接到它。点击或按 Enter 键即可打开。",
  "graph.pageLinks": "本页与其他页面的链接",
  "graph.outgoing": "本页链接到的页面",
  "graph.outgoingNone": "本页没有链接到其他页面。",
  "graph.incoming": "链接到本页的页面",
  "graph.incomingNone": "没有其他页面链接到本页。",
  "graph.seeAll": "查看所有页面之间的链接关系",
  "graph.allPages": "每个页面及其链接",
};

/** Every key the engine asks for, for a host that builds its overrides from its own catalog. */
export const ENGINE_MESSAGE_KEYS: readonly EngineMessageKey[] = Object.keys(en).filter(
  (key): key is EngineMessageKey => key in en,
);

/** The languages the engine has words for. Any other language gets the English. */
export const ENGINE_CATALOGS: Readonly<Record<string, EngineMessages>> = {
  en,
  "zh-CN": zhCN,
};
