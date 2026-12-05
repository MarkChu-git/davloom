# 用 Docker 自托管

镜像在 Bun 上运行 Davloom：记录存在 SQLite 中，文件存在兼容 S3 的存储里。`deploy/docker/compose.yaml` 默认连同 RustFS 一起启动，换成其他兼容 S3 的存储也行。

## 搭配 RustFS

创建 `deploy/docker/.env`（不要提交；构建镜像时会排除它）：

```bash
DAVLOOM_SECRET=<at least 32 random bytes, e.g. from: openssl rand -base64 48>
RUSTFS_SECRET_KEY=<a password for RustFS>
# The address people open. For a first try on this machine, leave it out and open localhost.
# DAVLOOM_URL=https://files.example.com
# Optional: registration and import then ask for it (e.g. from: openssl rand -base64 32).
# DAVLOOM_SETUP_TOKEN=<a random token>
```

要让 Davloom 连接 RustFS，在 `compose.yaml` 里 `davloom` 服务的环境中加入下面几项（或写进 `.env`，并加上对应的 `${…}` 条目）：

```yaml
DAVLOOM_S3_ENDPOINT: http://rustfs:9000
DAVLOOM_S3_ACCESS_KEY_ID: davloom
DAVLOOM_S3_SECRET_ACCESS_KEY: ${RUSTFS_SECRET_KEY}
```

然后启动服务，打开 `http://localhost:3000`（如果设置了 `DAVLOOM_URL`，就打开那个地址，登录时也要求使用它）：

```bash
docker compose -f deploy/docker/compose.yaml up -d
```

首次启动时，Davloom 会在存储桶 `davloom` 不存在的情况下创建它。启动后立刻打开页面，创建你的账户：第一个账户成为所有者，之后注册永久对所有人关闭；Davloom 同时会在该存储桶上创建后端 `Default` 和挂载点 `files`。在此之前，任何能访问这个地址的人都能抢先注册；设置 `DAVLOOM_SETUP_TOKEN` 后，注册和导入都要先提供它。对外开放前，请先用反向代理（例如 Caddy）套上 HTTPS：WebDAV 客户端的每个请求都会携带 API 密钥。

只有在本机（`localhost`、`127.0.0.1`、`::1`）上，Davloom 才会通过明文 HTTP 提供 WebDAV 和 API。从其他地址访问一律返回 403，有两种例外：前面的代理发送了 `X-Forwarded-Proto: https`（Caddy 和 nginx 都能做到），或者你设置 `DAVLOOM_ALLOW_HTTP=1`，在可信网络中允许明文 HTTP。健康检查 `/api/health` 不受这些限制。Davloom 按请求所指向的地址判断“本机”，所以如果代理对其他机器提供明文 HTTP，又把请求转发给 `localhost`，这项检查就形同虚设。Davloom 前面的代理必须提供 HTTPS，并发送 `X-Forwarded-Proto`。

Finder 可以直接使用裸地址 `https://<host>`。根路径收到 WebDAV 方法时，会返回 308 重定向到 `/dav/`；重定向的地址取自 `DAVLOOM_URL`，没有设置时取请求所发往的地址，代理发送了 `X-Forwarded-Proto: https` 时则使用 `https://`。Finder 不接受从 HTTPS 重定向到明文 HTTP，所以在代理之后，这两项请至少设置一项。

缺少控制台的构建产物（`apps/web/dist/client` 或 `DASHBOARD_DIRECTORY`）时，Bun 服务器仍能启动：WebDAV 和 API 照常工作，控制台的路径返回 503 和一个提示缺少构建产物的页面，日志里也会提示一次。Docker 镜像始终包含构建产物。

## 放在反向代理之后

把 `DAVLOOM_URL` 设为用户访问的地址，例如 `https://files.example.com`。Davloom 只接受来自该地址页面的 API 修改请求，通行密钥也绑定在这个地址上。不设置时，Davloom 接受来自每个请求 `Host` 所写地址的修改请求，并在启动时记录一条警告。此时如果代理改写了 `Host`，控制台上的每次修改（包括注册）都会返回 403 `cross_site`。所以代理必须原样转发客户端的 `Host`，并告知客户端用的是 HTTPS。

登录按客户端地址限速。放在代理之后，所有请求都来自代理，全部客户端就共用一个限额，任何人都能让所有者无法登录。请在 `DAVLOOM_TRUSTED_PROXIES` 里列出你的代理，值是以逗号或空格分隔的地址或 CIDR 范围。只有请求来自这些地址时，Davloom 才读取 `X-Forwarded-For`：从右向左，取第一个不属于可信代理的地址作为客户端地址。不要列出会原样转发他人所写 `X-Forwarded-For` 的代理，也不要列出客户端可能从中发出请求的范围。条目不是地址或范围时，Davloom 拒绝启动。

Caddy 会原样转发 `Host`，并自动设置 `X-Forwarded-For` 和 `X-Forwarded-Proto`：

```caddyfile
files.example.com {
	reverse_proxy davloom:3000
}
```

nginx 默认把上游名称当作 `Host` 发出，需要显式设置：

```nginx
server {
    listen 443 ssl;
    server_name files.example.com;
    client_max_body_size 0;
    location / {
        proxy_pass http://davloom:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_request_buffering off;
    }
}
```

两种代理只要在 Docker 网络内，都这样设置：

```bash
DAVLOOM_URL=https://files.example.com
# The proxy's address as Davloom sees it, such as the Docker network's range.
DAVLOOM_TRUSTED_PROXIES=172.16.0.0/12
```

## 设置

| 变量                                                       | 含义                                                                              |
| ---------------------------------------------------------- | --------------------------------------------------------------------------------- |
| `DAVLOOM_SECRET`                                           | 必填，至少 32 字节。用于对会话签名、加密 S3 密钥。                                |
| `DAVLOOM_CHECK_LEAKED_PASSWORDS`                           | 设为 `off` 时，跳过对新密码的 Have I Been Pwned 检查（见下文）。                  |
| `DAVLOOM_URL`                                              | 公开地址。通行密钥需要它；设置后，API 只接受来自该地址的修改请求。                |
| `DAVLOOM_SETUP_TOKEN`                                      | 可选。设置后，注册和导入都要提供它；不设置时，第一个访问者即可注册。              |
| `DAVLOOM_TRUSTED_PROXIES`                                  | 反向代理的地址或 CIDR 范围；来自它们的请求，以 `X-Forwarded-For` 确定客户端地址。 |
| `DAVLOOM_DATA_DIR`                                         | SQLite 存放 `davloom.sqlite` 的目录；镜像中为 `/data`，是一个卷。                 |
| `DAVLOOM_S3_ENDPOINT`                                      | 默认后端的 S3 兼容端点，例如 `http://rustfs:9000`。                               |
| `DAVLOOM_S3_ACCESS_KEY_ID`, `DAVLOOM_S3_SECRET_ACCESS_KEY` | 该端点的凭据。                                                                    |
| `DAVLOOM_S3_BUCKET`                                        | 存储桶，默认为 `davloom`。                                                        |
| `DAVLOOM_S3_REGION`                                        | 默认为 `us-east-1`。                                                              |
| `DAVLOOM_S3_PREFIX`                                        | 存储桶内的键前缀，以 `/` 结尾；默认为空。                                         |
| `DAVLOOM_S3_FORCE_PATH_STYLE`                              | 默认为 true；若存储要求把存储桶放在主机名中，设为 `false`。                       |
| `DAVLOOM_ALLOW_HTTP`                                       | 设为 `1` 时，对任何地址都通过明文 HTTP 提供 WebDAV 和 API，仅适用于可信的局域网。 |
| `HOST`, `PORT`                                             | 服务器的监听地址；镜像中为 `0.0.0.0:3000`。                                       |

之后还可以通过 API 添加更多兼容 S3 的后端（`POST /api/backends`，并带上 `kind:
"s3"`），它们的密钥会用 `DAVLOOM_SECRET` 加密保存。

Davloom 拒绝短于 12 个字符的密码，也拒绝出现在已知泄露中的密码。后一项检查通过 Have I Been Pwned 的区间 API（`api.pwnedpasswords.com`）完成，只有密码 SHA-1 哈希的前五个字符会离开服务器。该 API 无法访问时，Davloom 不会放行未经检查的密码，而是拒绝它并返回 `password_check_failed`（503）。在无法访问互联网的网络中，请设置 `DAVLOOM_CHECK_LEAKED_PASSWORDS=off`。

## 不使用 Docker

```bash
bun install --frozen-lockfile
bun run --filter @davloom/web build
DAVLOOM_SECRET=… DAVLOOM_S3_ENDPOINT=… bun apps/api/src/entry.bun.ts
```

## 冒烟测试

账户和读写 API 密钥都创建好后，在本仓库的检出目录里对整套服务做端到端检查：

```bash
DAVLOOM_SMOKE_KEY=dav_… bun scripts/smoke.ts http://localhost:3000
```

`docs/deployment/cloudflare.md` 列出了它的检查项。
