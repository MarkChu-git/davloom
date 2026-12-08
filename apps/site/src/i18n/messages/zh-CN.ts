import type { Messages } from "../translate";

/**
 * The same keys as en.ts in Simplified Chinese. TypeScript fails when a key is missing, and
 * messages.test.ts fails when a text is empty or its placeholders or tags differ from the English.
 * The wording follows the glossary of docs/i18n.md.
 */
export const zhCN: Messages = {
  "brand.name": "Davloom",

  "nav.docs": "文档",
  "nav.api": "API",
  "nav.quickstart": "快速开始",
  "nav.menu": "导航",
  "nav.site": "站点",
  "nav.open": "打开导航",
  "nav.close": "关闭导航",
  "nav.documentation": "文档",
  "nav.apiReference": "API 参考",
  "nav.overview": "概览",

  "theme.toggle": "切换颜色模式",
  "language.label": "语言",
  "github.label": "GitHub",

  "search.trigger": "搜索",
  "search.dialog": "搜索文档和 API 参考",
  "search.placeholder": "搜索文档和 API……",
  "search.empty": "没有找到相关内容",

  "doc.onThisPage": "本页目录",
  "doc.edit": "在 GitHub 上编辑本页",
  "doc.anchor": "链接到本节",
  "doc.lastUpdated": "最后更新于 {date}",
  "doc.breadcrumb": "面包屑导航",
  "doc.actions": "页面操作",
  "doc.copyMarkdown": "复制 Markdown",
  "doc.copied": "已复制",
  "code.copy": "复制代码",
  "doc.example.preview": "效果",
  "doc.example.markdown": "源码",
  "code.copied": "已复制",
  "doc.viewMarkdown": "查看 Markdown",
  "doc.openIn": "在以下应用中打开",
  "doc.openClaude": "在 Claude 中打开",
  "doc.openChatGPT": "在 ChatGPT 中打开",
  "doc.feedback": "反馈本页的问题",
  "doc.suffix": "Davloom",
  "callout.note": "注意",
  "callout.info": "说明",
  "callout.tip": "提示",
  "callout.important": "重要",
  "callout.warning": "警告",
  "callout.danger": "危险",
  "callout.success": "成功",
  "pager.previous": "上一页",
  "pager.next": "下一页",
  "pager.link": "{direction}：{label}",

  "ref.suffix": "API 参考 | Davloom",
  "ref.title": "管理 API",
  "ref.description": "Davloom 管理 API 的全部路由：请求怎么写，会得到什么响应。",
  "ref.intro":
    "控制台靠这套 API 管理实例，你的脚本同样可以。所有路由都位于实例的 <code>/api</code> 之下，收发 JSON；文档直接由服务器校验请求所用的同一套模式生成，因此不会与实际行为脱节。",
  "ref.authTitle": "身份验证",
  "ref.authBody":
    "除健康检查、注册和验证外，调用路由都需要会话：先通过 Better Auth 登录，保存会话 Cookie，之后每个请求都带上它。会修改数据的请求，还须在 <code>origin</code> 请求头里写明实例的地址。",
  "ref.authMore":
    "Better Auth 在 <code>/api/auth</code> 下自带的路由不在此列。想下载 OpenAPI 文档或查看错误码，请前往<link>管理 API</link>。",
  "ref.pathParameters": "路径参数",
  "ref.queryParameters": "查询参数",
  "ref.requestBody": "请求体",
  "ref.bodyAsJson": "{type}，JSON 格式",
  "ref.responses": "响应",
  "ref.response": "响应 {status}",
  "ref.request": "请求",
  "ref.refusal":
    '请求被拒绝时，返回的 JSON 形如 <code>{ "error": { "code": "…" } }</code>。全部错误码见<link>管理 API</link>。',
  "ref.public": "无需会话。",
  "ref.session": "需要会话：请带上登录时得到的 Cookie，详见<link>身份验证</link>。",
  "ref.required": "必填",
  "ref.oneOf": "可取值：",

  "landing.badge": "可在 Workers 免费套餐上运行",
  "landing.title": "你自己的 WebDAV 网盘，免费运行在 <phrase>Cloudflare Workers 上</phrase>",
  "landing.lead":
    "Davloom 是开源的 WebDAV 存储服务器，自带网页控制台。一键部署，或用 Docker 自托管，再用 Finder、Windows 资源管理器或 rclone 挂载，就像一块属于你的云盘。",
  "landing.getStarted": "快速开始",
  "landing.deploy": "部署到 Cloudflare",
  "landing.filesAlt": "Davloom 控制台的“文件”页，显示某个挂载点里的文件夹和文件",
  "landing.stat.rfc": "WebDAV Class 1 和 2",
  "landing.stat.cost": "Cloudflare Workers 免费套餐即可运行",
  "landing.stat.backends": "种存储后端",
  "landing.stat.license": "开源，随时自托管",
  "landing.features.title": "一块网盘该有的，都在这里",
  "landing.features.lead": "让客户端放心的协议引擎，可划定范围的密钥，以及由你选择的存储。",
  "landing.feature.webdav.title": "WebDAV Class 1 和 2",
  "landing.feature.webdav.text":
    "完整实现 RFC 4918 的各个方法，包括 LOCK 和 UNLOCK。Finder、Windows 资源管理器和 rclone 都能读写挂载，litmus 的全部测试套件也已通过。",
  "landing.feature.keys.title": "专为客户端准备的 API 密钥",
  "landing.feature.keys.text":
    "每个密钥可设为只读或读写，可以设置有效期，也能限定在某些挂载点或文件夹内。管理员密码永远不会用于 WebDAV。",
  "landing.feature.storage.title": "自选存储后端",
  "landing.feature.storage.text":
    "Cloudflare Durable Objects（免费的默认选项）、Cloudflare R2，或任何兼容 S3 的存储。挂载点会把整个后端，或其中的某个文件夹，发布在 /dav/<mount>/。",
  "landing.feature.proven.title": "经过证明的判断逻辑",
  "landing.feature.proven.text":
    "凡是不涉及 I/O、只负责决定结果的规则，都用 Bend 2 编写并经过证明；实际运行的代码，正是由这些已证明的代码编译而来。",
  "landing.feature.free.title": "在 Cloudflare Workers 上免费运行",
  "landing.feature.free.text":
    "Workers 免费套餐即可运行，无需绑定支付方式。点一下按钮，就会在你的账户里创建好 Worker，以及它的 D1 数据库和 Durable Objects。",
  "landing.feature.dashboard.title": "精心打磨的控制台",
  "landing.feature.dashboard.text":
    "支持英文和简体中文、浅色和深色模式，从手机到宽屏都得心应手。登录可用两步验证和通行密钥，每次执行会销毁数据的操作之前，都会请你再确认一次身份。",
  "landing.run.title": "随你选择，在哪里运行",
  "landing.run.lead":
    "控制台和 WebDAV 地址完全相同，既可以放在 Cloudflare 上，也可以跑在你自己掌控的机器上。",
  "landing.run.cloudflare": "Cloudflare Workers 免费套餐",
  "landing.run.cloudflareText":
    "只需点一下按钮。Cloudflare 会把仓库复制到你的账户，创建 Worker 以及它的 D1 数据库和 Durable Objects，让你填一个密钥，随后自动部署。",
  "landing.run.guide": "查看指南",
  "landing.run.docker": "Docker",
  "landing.run.dockerComment":
    "# 先写好 deploy/docker/.env，并照 Docker 页面所示，让 Davloom 连上 RustFS。",
  "landing.run.dockerGuide": "Docker 指南",
  "landing.dashboard.title": "在浏览器里轻松管理",
  "landing.dashboard.lead": "为不同的客户端创建权限和范围各异的密钥，再把存储后端发布成挂载点。",
  "landing.dashboard.credentialsAlt": "“凭据”页：列出 API 密钥及其权限、范围、有效期和状态",
  "landing.dashboard.storageAlt":
    "“存储与挂载”页：一个 Durable Objects 后端、一个兼容 S3 的后端，以及各自的挂载点",
  "landing.connect.title": "凡是支持 WebDAV 的地方，都能挂载",
  "landing.connect.lead": "先在“凭据”页创建 API 密钥，再把它当作密码填入即可，用户名随意。",
  "landing.connect.button": "连接你的客户端",
  "landing.footer.license": "Davloom 依据 GNU Affero 通用公共许可证第 3 版（仅此版本）开源。",
  "landing.footer.docs": "文档",

  "notFound.title": "找不到这个页面",
  "notFound.body": "你要找的页面不存在，或者已经搬走了。可以从首页、文档或 API 参考重新开始。",
  "notFound.home": "回到首页",

  "meta.title": "Davloom：属于你自己的 WebDAV 网盘",
  "meta.description":
    "Davloom 是开源的 WebDAV 存储服务器，自带网页控制台。可免费运行在 Cloudflare Workers 上，也可用 Docker 自托管。",
};
