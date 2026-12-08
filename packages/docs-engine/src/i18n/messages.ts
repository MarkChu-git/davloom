/**
 * The words the engine's own blocks show a reader: the title of a callout, the label of the button
 * that copies a code block, the name of a diagram. A host may replace any of them through
 * `DocsEngineProvider` and gives the engine its language the same way.
 *
 * Braces hold a placeholder, such as `{name}`; none is used yet. The Chinese is written as the
 * Dashboard and the site write it: natural Chinese, with full-width punctuation next to Chinese.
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
  "doc.anchor": "Link to this section",
  "doc.example.markdown": "Markdown source",
  "doc.example.preview": "Result",
  "doc.onThisPage": "Sections on this page",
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
  "doc.anchor": "链接到本节",
  "doc.example.markdown": "Markdown 源码",
  "doc.example.preview": "效果",
  "doc.onThisPage": "本页小节",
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
