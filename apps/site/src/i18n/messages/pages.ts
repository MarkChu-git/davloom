import type { PageTranslation } from "@davloom/docs-engine/site";

/**
 * What the navigation says about a page of the documentation and about its groups, in Chinese: a
 * page by its file, a group by its English title. English is the data of site.ts. messages.test.tsx
 * fails when a page or a group has no entry here.
 */
export const ZH_GROUPS: Readonly<Record<string, string>> = {
  "Get started": "开始使用",
  "Install and run": "安装与运行",
  "How it works": "工作原理",
  "For contributors": "参与贡献",
  Reference: "参考",
  // A folder, a separator and a link of the sidebar are translated as a group's title is.
  "Writing the docs": "编写文档",
  "For maintainers": "写给维护者",
  "Source code on GitHub": "GitHub 上的源代码",
};

export const ZH_PAGES: Readonly<Record<string, PageTranslation>> = {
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
    description: "用文本（DOT 和 Mermaid）绘制的图表、KaTeX 公式，以及页内目录。",
  },
  "apps/site/content/writing-mdx.mdx": {
    label: "用 MDX 编写",
    description: "用 MDX（可以嵌入 React 组件的 Markdown）编写页面：怎么写，以及代价是什么。",
  },
  "apps/site/content/writing-layout.md": {
    label: "侧边栏、页面和语言",
    description: "文档的侧边栏、顶栏、页面框架、配色模式和语言是怎样设置的。",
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
