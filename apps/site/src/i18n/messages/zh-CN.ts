import type { Messages } from "../translate";

/**
 * The same keys as en.ts in Simplified Chinese. TypeScript fails when a key is missing, and
 * messages.test.ts fails when a text is empty or its placeholders or tags differ from the English.
 * The wording follows the glossary of docs/i18n.md.
 */
export const zhCN: Messages = {
  "brand.name": "Davloom",

  "nav.docs": "文档",
  "nav.api": "API 参考",
  "nav.quickstart": "部署指南",
  "nav.menu": "菜单",
  "nav.site": "主要页面",
  "nav.open": "打开菜单",
  "nav.close": "关闭菜单",
  "nav.documentation": "文档",
  "nav.apiReference": "API 参考",
  "nav.overview": "API 概览",

  "theme.toggle": "切换浅色或深色模式",
  "language.label": "切换语言",
  "github.label": "GitHub 上的源代码",

  "search.trigger": "搜索文档",
  "search.dialog": "搜索文档和 API 参考",
  "search.placeholder": "输入关键词，搜索文档和 API 参考……",
  "search.empty": "没有找到结果。请换个词，或者少输几个字。",

  "doc.onThisPage": "本页小节",
  "doc.edit": "在 GitHub 上编辑本页",
  "doc.anchor": "链接到本节",
  "doc.lastUpdated": "最后更新于 {date}",
  "doc.breadcrumb": "当前位置",
  "doc.actions": "页面操作",
  "doc.copyMarkdown": "复制本页 Markdown",
  "doc.copied": "已复制到剪贴板",
  "code.copy": "复制代码",
  "doc.example.preview": "效果",
  "doc.example.markdown": "Markdown 源码",
  "code.copied": "已复制到剪贴板",
  "doc.viewMarkdown": "查看本页 Markdown 源码",
  "doc.openIn": "询问 AI 或查看源码",
  "doc.openClaude": "向 Claude 询问本页",
  "doc.openChatGPT": "向 ChatGPT 询问本页",
  "doc.feedback": "反馈本页的问题",
  "doc.suffix": "Davloom",
  "diagram.name": "图表",
  "diagram.failed": "无法绘制这张图。请点页面下方的“反馈本页的问题”告诉我们。",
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
    "控制台靠这套 API 管理实例（你部署的 Davloom），你的脚本同样可以。所有路由都位于实例的 <code>/api</code> 之下，收发 JSON；文档直接由服务器校验请求所用的同一套模式生成，因此不会与实际行为脱节。文件存放在“后端”（存储位置）里；“挂载点”把一个后端，或其中的某个文件夹，发布成 WebDAV 地址。",
  "ref.authTitle": "身份验证",
  "ref.authBody":
    "除健康检查、注册和验证外，调用路由都需要会话（即已登录的状态）：先通过 Davloom 使用的登录组件 Better Auth 登录，保存会话 Cookie，之后每个请求都带上它。会修改数据的请求，还须在 <code>origin</code> 请求头里写明实例的地址。",
  "ref.authMore":
    "Better Auth 在 <code>/api/auth</code> 下自带的路由不在此列。想下载 OpenAPI 文档（机器可读的路由说明）或查看错误码，请前往<link>管理 API 指南</link>。",
  "ref.pathParameters": "路径参数",
  "ref.queryParameters": "查询参数",
  "ref.requestBody": "请求体",
  "ref.bodyAsJson": "JSON 请求体，类型为 {type}",
  "ref.responses": "响应",
  "ref.response": "响应示例（{status}）",
  "ref.request": "请求示例",
  "ref.refusal":
    '请求被拒绝时，返回的 JSON 形如 <code>{ "error": { "code": "…" } }</code>。全部错误码见<link>管理 API 指南</link>。',
  "ref.public": "无需登录。",
  "ref.session": "需要先登录：请带上登录时得到的 Cookie，详见<link>身份验证</link>。",
  "ref.required": "必填",
  "ref.oneOf": "可取值：",

  "landing.badge": "可在 Cloudflare 免费运行，无需绑定支付方式",
  "landing.title": "你自己的 WebDAV 网盘，免费运行在 <phrase>Cloudflare Workers 上</phrase>",
  "landing.lead":
    "Davloom 是开源的自建文件存储，支持 WebDAV 协议：Finder、Windows 资源管理器和 rclone（一款命令行文件工具）都能把它当作网络磁盘使用，并由网页控制台来管理。一键部署，或用 Docker 自托管。",
  "landing.getStarted": "开始部署",
  "landing.deploy": "部署到 Cloudflare",
  "landing.filesAlt": "Davloom 控制台的“文件”页，显示某个挂载点（命名的存储位置）里的文件夹和文件",
  "landing.stat.rfc": "完整支持 WebDAV 标准",
  "landing.stat.cost": "即可在 Cloudflare 免费套餐上运行",
  "landing.stat.backends": "种存储方式可选",
  "landing.stat.license": "开源，可自行部署",
  "landing.features.title": "一块网盘该有的，都在这里",
  "landing.features.lead": "能与你已在用的应用配合，密钥可限定权限，存储由你选择。",
  "landing.feature.webdav.title": "像网络磁盘一样打开",
  "landing.feature.webdav.text":
    "完整实现 WebDAV（RFC 4918，Class 1 和 2，含加锁）的各个方法，Finder、Windows 资源管理器和 rclone 都靠这套标准访问远程文件，可读写打开。WebDAV 标准合规测试 litmus 的全部测试套件，它也都通过了。",
  "landing.feature.keys.title": "每个应用一把密钥",
  "landing.feature.keys.text":
    "为每个应用或设备各建一把 API 密钥。密钥可设为只读或读写，可以设置有效期，也能限定只能访问某些文件夹。管理员密码永远不会用于 WebDAV。",
  "landing.feature.storage.title": "自选文件存放位置",
  "landing.feature.storage.text":
    "文件可存放在 Cloudflare Durable Objects（Cloudflare 内置存储，免费，默认选项）、Cloudflare R2，或任何兼容 S3 的存储。再用“挂载点”把一个存储位置，或其中的某个文件夹，发布为 /dav/photos/ 这样的 WebDAV 地址。",
  "landing.feature.proven.title": "经证明正确的规则",
  "landing.feature.proven.text":
    "凡是只负责判定“能不能做”、不涉及文件或网络访问的规则，都用支持数学证明的语言 Bend 2 编写并经过证明；实际运行的代码，正是由这些已证明的代码编译而来。",
  "landing.feature.free.title": "在 Cloudflare 上免费运行",
  "landing.feature.free.text":
    "Cloudflare 免费套餐即可运行，无需绑定支付方式。点一下按钮，就会在你的 Cloudflare 账户里创建好全部所需：应用本身（Worker）、数据库（D1）和存储（Durable Objects）。",
  "landing.feature.dashboard.title": "网页控制台，随时管理",
  "landing.feature.dashboard.text":
    "支持英文和简体中文、浅色和深色模式，从手机到宽屏都能用。登录可用两步验证和通行密钥，每次执行会删除数据的操作之前，都会请你再确认一次身份。",
  "landing.run.title": "随你选择，在哪里运行",
  "landing.run.lead":
    "控制台和 WebDAV 地址完全相同，既可以放在 Cloudflare 上，也可以跑在你自己掌控的机器上。",
  "landing.run.cloudflare": "在 Cloudflare 上（免费套餐）",
  "landing.run.cloudflareText":
    "只需点一下按钮。Cloudflare 会把项目复制到你的账户，创建应用、数据库和存储，让你填一个密钥（一串足够长的随机字符），随后自动部署。",
  "landing.run.guide": "阅读 Cloudflare 部署指南",
  "landing.run.docker": "Docker",
  "landing.run.dockerComment": "# 先创建 deploy/docker/.env，做法见 Docker 指南。",
  "landing.run.dockerGuide": "阅读 Docker 指南",
  "landing.dashboard.title": "在浏览器里轻松管理",
  "landing.dashboard.lead":
    "在浏览器里创建密钥、选择文件存放位置，并把文件夹发布成挂载点（WebDAV 地址）。",
  "landing.dashboard.credentialsAlt": "“凭据”页：列出 API 密钥及其权限、范围、有效期和状态",
  "landing.dashboard.storageAlt":
    "“存储与挂载”页：一个 Durable Objects 后端、一个兼容 S3 的后端，以及各自的挂载点",
  "landing.connect.title": "任何支持 WebDAV 的应用都能连接",
  "landing.connect.lead":
    "在控制台打开“凭据”页，创建 API 密钥并把它当作密码填入，用户名随意。以 rclone 为例：",
  "landing.connect.button": "查看如何连接你的设备",
  "landing.footer.license": "Davloom 依据 GNU Affero 通用公共许可证第 3 版（仅此版本）开源。",
  "landing.footer.docs": "文档",
  "landing.footer.source": "源代码",

  "notFound.title": "找不到这个页面",
  "notFound.body": "这个页面不存在，或者已经搬走了。请检查地址，或从首页、文档、API 参考重新开始。",
  "notFound.home": "回到首页",

  "meta.title": "Davloom：属于你自己的 WebDAV 网盘",
  "meta.description":
    "Davloom 是开源的 WebDAV 存储服务器，自带网页控制台。可免费运行在 Cloudflare Workers 上，也可用 Docker 自托管。",
};
