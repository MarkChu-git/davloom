import type { Locale } from "../locale";

/**
 * The sentences of the OpenAPI document that the reference shows, in Chinese: the description of
 * an answer and of a field, by their English text. English is the document's own. api.test.ts fails
 * when the document has a sentence that has no entry here, or an entry for a sentence it lost.
 */
export const ZH_API_TEXT: Readonly<Record<string, string>> = {
  "1 to 100 events; 50 when absent.": "1 到 100 条事件；缺省为 50。",
  "1 to 3650 days; null never expires.": "1 到 3650 天；null 表示永不过期。",
  "A collection inside the backend; empty for its root.": "后端内的一个集合；留空表示其根目录。",
  "A new name, when backendId is absent.": "新的名称，在没有 backendId 时使用。",
  "A new secret access key; empty keeps the stored one.":
    "新的 Secret Access Key；留空则保留已存的。",
  "A path segment of up to 64 characters.": "最长 64 个字符的路径段。",
  "A refusal, with its code": "拒绝，附带错误码",
  "A storage kind of the instance; durable-object when empty.":
    "实例的一种存储类型；留空时为 durable-object。",
  "Adds a storage backend": "添加存储后端",
  "An S3-compatible store's secret access key.": "S3 兼容存储的 Secret Access Key。",
  "An email to sign in with, or empty.": "用于登录的邮箱，或留空。",
  "Asks every backend whether it answers": "询问每个后端是否正常响应",
  "Asks one backend whether it answers": "询问某个后端是否正常响应",
  "Chooses the default backend for new Mounts": "选定新挂载点默认使用的后端",
  "Creates a Mount": "创建挂载点",
  "Creates an API Key": "创建 API 密钥",
  "DAVLOOM_SETUP_TOKEN, when the deployment sets one.":
    "DAVLOOM_SETUP_TOKEN，在部署设置了它时填写。",
  "Exports the instance, encrypted under a new key": "用新的密钥加密，导出整个实例",
  "How many times it happened within the minute.": "这一分钟内发生了多少次。",
  "Imports an export in place of registering the owner": "导入导出文件，代替注册所有者",
  "Machine-readable, such as invalid_input, invalid_json or invalid_body.":
    "机器可读的错误码，例如 invalid_input、invalid_json 或 invalid_body。",
  "No session (unauthorized)": "没有会话（unauthorized）",
  "Opens the file; shown only in this answer.": "用来打开文件；只在这次回答里显示。",
  "Pass as `before` for the next page; null on the last.":
    "作为 `before` 传入即可取下一页；最后一页为 null。",
  "Points the Mount at this backend; the name is then ignored.":
    "让挂载点指向这个后端；此时名称会被忽略。",
  "Confirms it is you again before a sensitive action": "为敏感操作再次确认是你本人",
  "Registers the owner, then closes registration": "注册所有者，并随即关闭注册",
  "Removes a Mount": "移除挂载点",
  "Removes a backend no Mount uses": "移除不再被任何挂载点使用的后端",
  "Renames a Mount, or points it at another backend": "重命名挂载点，或改指向另一个后端",
  "Renames a backend or changes its settings": "重命名后端，或修改其设置",
  "Renames an API Key": "重命名 API 密钥",
  "Revokes an API Key": "撤销 API 密钥",
  "Roots such as /files/photos; null or absent for every Mount.":
    "根路径，例如 /files/photos；null 或缺省表示所有挂载点。",
  "The API Keys": "API 密钥",
  "The API the Dashboard uses. Better Auth's own routes under /api/auth are not listed.":
    "控制台使用的 API。/api/auth 下 Better Auth 自己的路由不在此列。",
  "The Mounts": "挂载点",
  "The `next` of the page before.": "上一页的 `next`。",
  "The audit trail, newest first": "审计日志，最新的在前",
  "The authenticator's code, when two-step verification is on.":
    "验证器的验证码，在开启两步验证时填写。",
  "The backend the Mount publishes.": "挂载点所发布的后端。",
  "The body does not match its schema (invalid_body)": "请求体不符合其结构（invalid_body）",
  "The body is not JSON (invalid_json)": "请求体不是 JSON（invalid_json）",
  "The client's address.": "客户端的地址。",
  "The collection inside the new backend.": "新后端内的集合。",
  "The display name; the username when empty.": "显示名称；留空时为用户名。",
  "The export key the export showed once.": "导出时只显示一次的导出密钥。",
  "The owner's password.": "所有者的密码。",
  "The secret, shown only in this answer.": "密钥内容，只在这次回答里显示。",
  "The session cookie of a sign-in through /api/auth.": "通过 /api/auth 登录得到的会话 cookie。",
  "The signed-in owner": "当前登录的所有者",
  "The storage backends": "存储后端",
  "The storage settings": "存储设置",
  "The username the owner signs in with.": "所有者登录用的用户名。",
  "This document": "即本文档",
  "Up to 64 characters.": "最长 64 个字符。",
  "Usage, Mounts and backends": "用量，以及挂载点和后端的概况",
  "WebDAV operations of the last 24 hours": "最近 24 小时的 WebDAV 操作",
  "What the action named, such as a key's or a Mount's name; never a secret.":
    "操作所指对象的名称，例如密钥或挂载点的名称；绝不会是密钥内容。",
  "When the owner last confirmed their identity, in ms.": "会话上一次确认身份的时间，单位为毫秒。",
  "Where this instance runs": "实例运行在什么环境",
  "Whether the owner may still register": "是否仍可注册所有者账户",
  "Whether the server answers": "服务器是否在正常响应",
  "Why username_refused, password_refused or email_refused refused the field, machine-readable: too_short, too_long, compromised (found in known breaches), taken, invalid_characters or invalid. `message` says the same in English.":
    "username_refused、password_refused 或 email_refused 为何拒绝该字段，机器可读：too_short、too_long、compromised（出现在已知泄露中）、taken、invalid_characters 或 invalid。`message` 用英文说明同样的内容。",
  "read-only or read-write.": "read-only（只读）或 read-write（读写）。",
};

/** A sentence of the OpenAPI document in a language: Chinese from the table, or its own English. */
export const apiText = (text: string, locale: Locale): string =>
  locale === "zh-CN" ? (ZH_API_TEXT[text] ?? text) : text;
