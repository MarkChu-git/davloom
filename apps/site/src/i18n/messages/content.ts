import type { Locale } from "../locale";

// What the navigation says about an operation of the API and its groups, in Chinese: a group by its
// English title, an operation by its id. English is the OpenAPI document. The Chinese of the pages of
// the documentation and of their groups is in pages.ts, which site.ts hands to the engine;
// messages.test.tsx fails when a page, a group or an operation has no entry.
export { ZH_GROUPS, ZH_PAGES } from "./pages";

interface OperationText {
  readonly title: string;
  readonly summary: string;
}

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
  deleteKeysId: { title: "作废密钥", summary: "作废 API 密钥" },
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
