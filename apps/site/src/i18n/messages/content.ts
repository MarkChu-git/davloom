import type { Locale } from "../locale";

/**
 * What the navigation says about a page of the documentation, an operation of the API and their
 * groups, in Chinese: a page by its file, a group by its English title, an operation by its id.
 * English is the data of content/nav.ts and the OpenAPI document. content.test.ts fails when a page,
 * a group or an operation has no entry here.
 */
interface PageText {
  readonly label: string;
  readonly description: string;
}

interface OperationText {
  readonly title: string;
  readonly summary: string;
}

export const ZH_GROUPS: Readonly<Record<string, string>> = {
  "Get started": "开始使用",
  "Install and run": "安装与运行",
  "How it works": "工作原理",
  "For contributors": "参与贡献",
  Reference: "参考",
};

export const ZH_PAGES: Readonly<Record<string, PageText>> = {
  "apps/site/content/introduction.md": {
    label: "简介",
    description: "认识 Davloom：它是什么，支持哪些协议，能在哪里运行。",
  },
  "apps/site/content/quickstart.md": {
    label: "部署指南",
    description: "快速开始：用 Cloudflare 免费套餐或 Docker 部署 Davloom，再创建你的账户。",
  },
  "apps/site/content/connect.md": {
    label: "连接你的设备",
    description:
      "用 API 密钥，把 Davloom 当作网络磁盘接入 Finder、Windows 资源管理器、rclone 或 Linux。",
  },
  "docs/deployment/cloudflare.md": {
    label: "部署到 Cloudflare",
    description: "一键部署或手动部署，以及 Cloudflare 免费套餐的限制。",
  },
  "docs/deployment/docker.md": {
    label: "Docker",
    description: "在你自己的机器上用 Docker 运行，文件存放在任意兼容 S3 的存储里。",
  },
  "docs/deployment/migration.md": {
    label: "迁移到另一个环境",
    description: "把 Davloom 的数据从 Cloudflare 或 Docker 导出，再导入另一边。",
  },
  "docs/deployment/release.md": {
    label: "发布与回滚",
    description: "写给维护者：新版本如何打标签、发布，出问题时又如何撤回。",
  },
  "docs/architecture/overview.md": {
    label: "架构",
    description: "Davloom 是怎样搭起来的：各个部分及其连接方式。",
  },
  "docs/i18n.md": {
    label: "控制台语言",
    description: "控制台如何在英文和简体中文之间切换。",
  },
  "apps/site/content/writing.md": {
    label: "编写文档",
    description: "页面里可以用的块：提示框、卡片、选项卡、步骤和折叠面板。",
  },
  "apps/site/content/writing-code.md": {
    label: "文件和代码块",
    description: "文件树，以及带标题、行号、标记行和 diff 的代码块。",
  },
  "apps/site/content/writing-diagrams.md": {
    label: "图表和数学公式",
    description: "用文本（DOT）绘制的图表、KaTeX 公式，以及页内目录。",
  },
  "docs/api.md": {
    label: "管理 API 指南",
    description: "控制台所用的 API：怎么调用、如何下载 OpenAPI 文档、有哪些错误码。",
  },
  "docs/security.md": {
    label: "安全",
    description: "Davloom 如何保护你的文件和密钥，以及检验这些保护的测试。",
  },
};

export const ZH_OPERATION_GROUPS: Readonly<Record<string, string>> = {
  Account: "账户",
  "API Keys": "API 密钥",
  Storage: "存储",
  Instance: "实例",
};

export const ZH_OPERATIONS: Readonly<Record<string, OperationText>> = {
  getRegistration: { title: "注册状态", summary: "查看是否仍可注册所有者账户" },
  postRegistration: { title: "注册所有者", summary: "注册所有者账户，并随即关闭注册" },
  postRegistrationImport: { title: "导入导出文件", summary: "导入导出文件，代替注册所有者" },
  postVerify: { title: "确认你的身份", summary: "为敏感操作再次确认是你本人" },
  postExport: { title: "导出实例", summary: "用新的密钥加密，导出整个实例" },
  getMe: { title: "已登录的所有者", summary: "当前登录的所有者" },
  getKeys: { title: "列出密钥", summary: "列出全部 API 密钥" },
  postKeys: { title: "创建密钥", summary: "创建 API 密钥" },
  patchKeysId: { title: "重命名密钥", summary: "重命名 API 密钥" },
  deleteKeysId: { title: "吊销密钥", summary: "吊销 API 密钥" },
  getBackends: { title: "列出后端", summary: "列出全部存储后端" },
  postBackends: { title: "添加后端", summary: "添加存储后端" },
  patchBackendsId: { title: "编辑后端", summary: "重命名后端，或修改其设置" },
  deleteBackendsId: { title: "移除后端", summary: "移除不再被任何挂载点使用的后端" },
  postBackendsCheck: { title: "检查所有后端", summary: "检查每个后端是否正常响应" },
  postBackendsIdVerify: { title: "检查某个后端", summary: "检查某个后端是否正常响应" },
  getSettingsStorage: { title: "存储设置", summary: "查看存储设置" },
  putSettingsStorage: { title: "设置默认后端", summary: "选定新挂载点默认使用的后端" },
  getMounts: { title: "列出挂载点", summary: "列出全部挂载点" },
  postMounts: { title: "创建挂载点", summary: "创建挂载点" },
  patchMountsId: { title: "编辑挂载点", summary: "重命名挂载点，或改指向另一个后端" },
  deleteMountsId: { title: "移除挂载点", summary: "移除挂载点" },
  getHealth: { title: "服务器健康检查", summary: "服务器是否在正常响应" },
  getOverview: { title: "用量概览", summary: "用量，以及挂载点和后端的概况" },
  getOperations: { title: "WebDAV 操作", summary: "最近 24 小时的 WebDAV 操作" },
  getInstance: { title: "实例信息", summary: "实例运行在什么环境" },
  getAudit: { title: "审计日志", summary: "审计日志，最新的在前" },
  getOpenapiJson: { title: "OpenAPI 文档", summary: "即本文档" },
};

/** The sentence a locale has for a page, or the page's own English one. */
export const pageText = (page: PageText & { readonly file: string }, locale: Locale): PageText =>
  locale === "zh-CN" ? (ZH_PAGES[page.file] ?? page) : page;

export const groupTitle = (title: string, locale: Locale): string =>
  locale === "zh-CN" ? (ZH_GROUPS[title] ?? title) : title;

export const operationGroupTitle = (title: string, locale: Locale): string =>
  locale === "zh-CN" ? (ZH_OPERATION_GROUPS[title] ?? title) : title;

export const operationText = (
  operation: OperationText & { readonly id: string },
  locale: Locale,
): OperationText => (locale === "zh-CN" ? (ZH_OPERATIONS[operation.id] ?? operation) : operation);

/**
 * The description of an operation's page, for search engines and the sharing card: its method and
 * path, then what it does, punctuated as the language is.
 */
export const operationDescription = (
  operation: OperationText & {
    readonly id: string;
    readonly method: string;
    readonly path: string;
  },
  locale: Locale,
): string => {
  const { summary } = operationText(operation, locale);
  const head = `${operation.method} ${operation.path}`;
  return locale === "zh-CN" ? `${head}：${summary}。` : `${head}: ${summary}.`;
};
