# 部署到 Cloudflare Workers 免费套餐

Davloom 能在 Workers 免费套餐上运行，不需要绑定支付方式。Worker 负责提供控制台和 WebDAV，D1 保存管理员、API 密钥、挂载点和锁等记录，每个存储后端对应一个基于 SQLite 的 Durable Object，文件内容按每行 1 MiB 存放。

## 免费套餐的限制

| 限制                                   | 对 Davloom 的影响                                           |
| -------------------------------------- | ----------------------------------------------------------- |
| 100 MB 请求体                          | 单次上传最多 100 MB；超出后 WebDAV PUT 返回 413。           |
| 每个 Durable Object 1 GB               | 一个存储后端约可存放 1 GB。需要更多空间，就多添加几个后端。 |
| 每个账户 5 GB Durable Object 存储      | 所有后端共用。                                              |
| 每天写入 100,000 行 Durable Object     | 每行 1 MiB，每天约可上传 100 GB；小文件越多，可上传的越少。 |
| D1：每天读取 500 万行，写入 100,000 行 | API 密钥缓存 30 s，WebDAV 客户端几乎不增加读取量。          |

R2 和兼容 S3 的后端都是可选项。启用 R2 需要绑定支付方式，所以只有 Worker 绑定了 R2，Davloom 才会提供 R2 这一类型。

## 使用按钮部署

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/MarkChu-git/davloom)

按钮只要求你有 Cloudflare 账户，以及 GitHub 或 GitLab 账户。点击后，它会依次完成这些事：

1. 把本仓库复制到你的 GitHub 或 GitLab 账户下，成为一个新仓库。
2. 读取仓库根目录的 `wrangler.jsonc`，在你的 Cloudflare 账户中创建其中列出的资源：Worker（默认名为 `davloom`，可以改）、D1 数据库（默认名为 `davloom`，可以改），以及存放文件的 Durable Object 命名空间。新数据库的 id 会写入副本的 `wrangler.jsonc`。
3. 询问机密 `DAVLOOM_SECRET`（列在 `.dev.vars.example` 中）。请使用至少 32 个随机字节，例如用 `openssl rand -base64 48` 生成，并自行备份：以后改动它，所有人都会退出登录，已保存的 S3 密钥也将无法读取。表单预填的值只是占位符，故意设得很短。用它部署的 Worker 会对每个 API 和 WebDAV 请求返回错误，不会带着一个公开的机密运行。
4. 把新仓库接入 Workers Builds，由它运行 `bun run build`（构建控制台）和 `bun run deploy`。后者按绑定名 `DB` 应用 D1 迁移，再用根目录的 `wrangler.jsonc` 部署。此后每次推送到新仓库，都会按同样的方式重新部署。

根目录的 `wrangler.jsonc` 取自 `apps/api/wrangler.jsonc`，只有三处不同：路径改为相对仓库根目录，去掉了项目自己的自定义域名，D1 数据库 id 换成了占位符。`scripts/root-wrangler-config.test.ts` 保证两份配置同步。Workers Builds 安装依赖时，使用 `package.json` 中 `packageManager` 指定的 Bun 版本。

部署完成后，打开 Worker 的地址 `https://davloom.<your subdomain>.workers.dev`，立刻创建你的账户：第一个账户成为所有者，此后注册对所有人关闭。在此之前，任何找到这个地址的人都能抢先注册。按钮没法在首次部署前设置可选的 `DAVLOOM_SETUP_TOKEN`；如果你不能马上注册，请先在 Worker 的 **设置 > 变量和机密** 中把它添加为机密。

想用自己的域名，就在 Cloudflare 控制台打开这个 Worker，到 **设置 > 域和路由 > 添加 > 自定义域** 添加域名（域名的区域必须在同一个账户下）。接着在 **设置 > 变量和机密** 添加普通变量 `DAVLOOM_URL`，例如 `https://files.example.com`。通行密钥依赖它，`keep_vars` 会让它在之后的部署中保留。如果想把域名写进代码，就在你副本的 `wrangler.jsonc` 里加一条 `routes`，写法与 `apps/api/wrangler.jsonc` 相同。

项目还没有把按钮流程完整跑通。已测试的有：`bun run build`，以及 Worker 的打包（用根目录配置执行 `wrangler deploy --dry-run`）；根目录配置也能在本地 workerd 中运行。尚未测试的有：按钮如何填写 D1 数据库 id、它的机密表单，以及在控制台中添加的自定义域名能否在下次构建后保留。这几项都以 Cloudflare 文档的描述为准。

## 手动部署

你需要 Bun 和一个 Cloudflare 账户。在仓库的克隆目录中先构建控制台（在仓库根目录运行，构建才会在 Bun 上执行）：

```bash
bun install --frozen-lockfile
bun run --filter @davloom/web build
cd apps/api
bunx --bun wrangler login
```

`apps/api/wrangler.jsonc` 描述的是项目自己的部署。部署你自己的实例前，先改两处：

- 删除 `routes` 条目（它写的是项目的自定义域名），或者把其中的 `pattern` 换成你账户下的域名。没有路由时，Worker 通过 `davloom.<you>.workers.dev` 提供服务。
- 把 D1 的 `database_id` 换成你接下来创建的数据库的 id。

创建 D1 数据库，再把它的 id 写入 `apps/api/wrangler.jsonc` 的 `d1_databases`：

```bash
bunx --bun wrangler d1 create davloom
```

应用迁移并部署：

```bash
bunx --bun wrangler d1 migrations apply davloom --remote
bunx --bun wrangler deploy
```

设置机密。`DAVLOOM_SECRET` 用来对会话签名、加密 S3 密钥。请使用至少 32 个随机字节，并自行备份：改动它会让所有人退出登录，已保存的 S3 密钥也将无法读取。

```bash
openssl rand -base64 48 | bunx --bun wrangler secret put DAVLOOM_SECRET
```

部署后立刻打开 Worker 的地址，创建你的账户。只有实例里还没有账户时才开放注册，所以第一个访问者会成为所有者；所有者一旦创建，注册就永久对所有人关闭。接着在凭据页创建 API 密钥，挂载 `https://<worker>/dav/`。Finder 也可以直接使用 `https://<worker>`，Worker 会把发到这里的 WebDAV 请求重定向到 `/dav/`。注册时会创建一个 Durable Objects 后端和挂载点 `files`。

注册之前，任何找到这个地址的人都能抢先注册。想堵上这个漏洞，请在部署前设置可选的机密 `DAVLOOM_SETUP_TOKEN`：之后注册（以及代替注册的导入）都要先提供它。不设置的话，部署后请立刻注册。

```bash
openssl rand -base64 32 | tee /dev/stderr | bunx --bun wrangler secret put DAVLOOM_SETUP_TOKEN
```

Davloom 拒绝短于 12 个字符的密码，也拒绝出现在已知泄露中的密码。后一项检查通过 Have I Been Pwned 的区间 API（`api.pwnedpasswords.com`）完成，只有密码 SHA-1 哈希的前五个字符会离开服务器。该 API 无法访问时，Davloom 不会放行未经检查的密码，而是拒绝它并返回 `password_check_failed`（503）。无法访问互联网的实例，可以设置普通变量 `DAVLOOM_CHECK_LEAKED_PASSWORDS=off` 来关闭这项检查。

普通变量 `DAVLOOM_URL` 指定公开地址，例如 `https://davloom.example.workers.dev` 或自定义域名。建议设置：通行密钥绑定在这个地址上，不设置就无法使用；设置后，API 只接受来自该地址页面的修改请求。不设置时，API 接受来自请求目标地址的修改请求。

登录按客户端地址在 D1 中限速。再次验证时，连续输错五次密码或验证器代码，会被锁定 15 分钟。

## 从 GitHub 部署

仓库配置好机密 `CLOUDFLARE_API_TOKEN` 和 `CLOUDFLARE_ACCOUNT_ID` 后，`.github/workflows/deploy.yml` 会在每次推送到 `main` 时部署。令牌需要这些权限：Workers Scripts 编辑、D1 编辑、账户设置读取；使用自定义域名时还要 Workers Routes 编辑。没有这两个机密时，工作流直接成功结束，不执行部署。

## 冒烟测试

`scripts/smoke.ts` 用一个读写 API 密钥，对运行中的部署做端到端检查。它会加载控制台，检查初始化状态和 Basic 质询，再完整走一遍 WebDAV 流程：在第一个挂载点下新建文件夹，在其中上传 1 MiB 文件、读取字节范围、设置死属性、加锁、复制和移动，最后删除该文件夹。

```bash
DAVLOOM_SMOKE_KEY=dav_… bun scripts/smoke.ts https://davloom.example.com
```

仓库配置了机密 `DAVLOOM_SMOKE_KEY` 和变量 `DAVLOOM_SMOKE_URL` 时，部署工作流会在每次部署后运行它。Docker 部署用同一套检查，兼容性测试也用它检查本地 workerd，以及 Bun 加 RustFS 的组合。
