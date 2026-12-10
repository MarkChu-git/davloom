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
  "language.label": "Change language",
  "search.trigger": "Search docs",
  "search.dialog": "Search the documentation and the API reference",
  "search.placeholder": "Type to search the docs and API reference…",
  "search.empty": "No results. Try a different or shorter word.",
  "doc.lastUpdated": "Last updated {date}",
  "doc.breadcrumb": "You are here",
  "doc.actions": "Page actions",
  "doc.copyMarkdown": "Copy page as Markdown",
  "doc.copied": "Copied to clipboard",
  "doc.viewMarkdown": "View page as Markdown",
  "doc.openIn": "Ask AI or view source",
  "doc.openClaude": "Ask Claude about this page",
  "doc.openChatGPT": "Ask ChatGPT about this page",
  "pager.previous": "Previous",
  "pager.next": "Next",
  "pager.link": "{direction}: {label}",
} as const;

/** A key of the engine's messages. */
export type EngineMessageKey = keyof typeof en;

/** The engine's messages in one language: every key, with a text. */
export type EngineMessages = Readonly<Record<EngineMessageKey, string>>;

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
  "language.label": "切换语言",
  "search.trigger": "搜索文档",
  "search.dialog": "搜索文档和 API 参考",
  "search.placeholder": "输入关键词，搜索文档和 API 参考……",
  "search.empty": "没有找到结果。请换个词，或者少输几个字。",
  "doc.lastUpdated": "最后更新于 {date}",
  "doc.breadcrumb": "当前位置",
  "doc.actions": "页面操作",
  "doc.copyMarkdown": "复制本页 Markdown",
  "doc.copied": "已复制到剪贴板",
  "doc.viewMarkdown": "查看本页 Markdown 源码",
  "doc.openIn": "询问 AI 或查看源码",
  "doc.openClaude": "向 Claude 询问本页",
  "doc.openChatGPT": "向 ChatGPT 询问本页",
  "pager.previous": "上一页",
  "pager.next": "下一页",
  "pager.link": "{direction}：{label}",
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
