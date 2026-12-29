# 管理 API

控制台通过 `/api` 下的管理 API 与 Davloom 通信。除了 Better Auth 自带的 `/api/auth` 路由，其余每条路由在 `packages/schema` 中都有一份契约，用 Effect Schema 描述它接收的 JSON 请求体、查询参数和返回内容。API 按这些 schema 解码请求体、编码响应，OpenAPI 文档也由同一批 schema 生成，因此文档不会和服务器的实际行为脱节。

[API 参考](/reference)列出了每条路由的字段，并给出 curl、JavaScript、Python 和 Go 的请求示例。本页说明它们的共同规则。

## 调用 API

先登录一次，之后每个请求都带上会话 cookie。会修改数据的请求还需要两个请求头：写明实例地址的 `origin`，以及 `content-type: application/json`，没有请求体时也一样。缺少它们会分别返回 `403`（`cross_site`）或 `415`（`unsupported_media_type`）。

下面的命令创建一个 API Key，用它通过 WebDAV 列出文件，最后作废它：

```sh
export DAVLOOM_URL=https://files.example.com

# 1. Sign in. The session cookie goes into jar.txt.
curl -c jar.txt -H 'content-type: application/json' -H "origin: $DAVLOOM_URL" \
  -d '{"username":"owner","password":"…"}' "$DAVLOOM_URL/api/auth/sign-in/username"

# 2. Create an API Key that can only read, for 30 days. Its secret is shown only in this answer.
curl -b jar.txt -H 'content-type: application/json' -H "origin: $DAVLOOM_URL" \
  -d '{"name":"Backup script","access":"read-only","expiresInDays":30}' "$DAVLOOM_URL/api/keys"
# {"id":"ZwtQ9XVyNGFmqsqNxzyy2fTrx2WZ6zuh","key":"dav_…"}

# 3. Use the key as the password of a WebDAV client. The username can be anything.
export DAVLOOM_KEY=dav_…
curl -u "backup:$DAVLOOM_KEY" -X PROPFIND -H 'depth: 1' "$DAVLOOM_URL/dav/files/"

# 4. Revoke the key by its id.
curl -b jar.txt -H 'content-type: application/json' -H "origin: $DAVLOOM_URL" \
  -X DELETE "$DAVLOOM_URL/api/keys/ZwtQ9XVyNGFmqsqNxzyy2fTrx2WZ6zuh"
```

用 JavaScript 登录并列出所有 API Key。这段代码可以在 Node.js 和 Bun 上运行：

```js
const base = process.env.DAVLOOM_URL;
let cookie = "";

const api = async (method, path, body) => {
  const response = await fetch(base + path, {
    method,
    headers: { cookie, origin: base, "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const answer = await response.json();
  if (!response.ok) throw new Error(`${method} ${path}: ${answer.error?.code ?? response.status}`);
  const set = response.headers.getSetCookie();
  if (set.length > 0) cookie = set.map((line) => line.split(";")[0]).join("; ");
  return answer;
};

await api("POST", "/api/auth/sign-in/username", {
  username: "owner",
  password: process.env.DAVLOOM_PASSWORD,
});
for (const key of await api("GET", "/api/keys")) {
  console.log(key.name, key.access, key.expiresAt ?? "never expires");
}
```

如果开启了两步验证，只用密码登录不会得到会话。

## 获取 OpenAPI 文档

`GET /api/openapi.json` 返回 OpenAPI 3.1 文档。和其他非公开路由一样，它需要会话，所以先登录，再带上会话 cookie：

```sh
# Sign in; the cookie jar keeps the session cookie.
curl -c jar.txt -H 'content-type: application/json' -H "origin: $DAVLOOM_URL" \
  -d '{"username":"owner","password":"…"}' "$DAVLOOM_URL/api/auth/sign-in/username"

# Read the document.
curl -b jar.txt "$DAVLOOM_URL/api/openapi.json" > davloom-openapi.json
```

已登录的浏览器可以直接打开 `/api/openapi.json`。文档里的 schema 使用 JSON Schema draft 2020-12（OpenAPI 3.1 采用的方言），所有具名 schema 都放在 `components/schemas` 下。没有会话的请求会返回 `401`，错误码为 `unauthorized`。公开路由（例如注册）在文档中以空的 `security` 标出。

没有运行中的实例时，也可以在 `packages/schema` 目录下用代码生成同一份文档：

```sh
bun -e 'import { openApiDocument } from "./src/index.ts"; console.log(JSON.stringify(openApiDocument("dev"), null, 2))'
```

CI 会运行 `apps/api/src/app.test.ts`，确认应用的每条 `/api` 路由都有契约并出现在文档里，也确认对外提供的文档就是生成的那一份。

## 错误

所有错误响应都是如下形状的 JSON：`{ "error": { "code": "…", "message": "…", "reason": "…", "issues": [ … ] } }`，其中只有 `code` 一定存在。错误码面向机器，保持稳定。`message` 是英文说明，仅在服务器有对应文字时提供。`reason` 同样面向机器且保持稳定，说明 `username_refused`、`password_refused` 或 `email_refused` 为何拒绝该字段：`too_short`、`too_long`、`compromised`（密码出现在已知的泄露数据中）、`taken`、`invalid_characters`（用户名含有字母、数字、`_` 和 `.` 以外的字符）或 `invalid`。客户端应根据错误码和 reason 显示本地化文案；遇到不认识的 reason，就退回显示 `message` 或自己的文案。

例如，把名称写成了数字：

```sh
curl -i -b jar.txt -H 'content-type: application/json' -H "origin: $DAVLOOM_URL" \
  -d '{"name":5}' "$DAVLOOM_URL/api/keys"
```

```json
{
  "error": {
    "code": "invalid_body",
    "message": "name: Expected string",
    "issues": [{ "path": ["name"], "message": "Expected string" }]
  }
}
```

| 状态码 | 错误码                   | 何时出现                                                                                                                                                 |
| ------ | ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 400    | `invalid_json`           | 请求体不是 JSON。空请求体按 `{}` 处理。                                                                                                                  |
| 422    | `invalid_body`           | 请求体或查询参数是合法的 JSON，但结构不对，例如该填字符串的地方给了数字。`issues` 以 `{ path, message }` 逐条列出问题所在，`path` 是通向该值的键和索引。 |
| 400    | `invalid_input`          | 值的类型没错，但服务不接受，例如名称为空或访问级别未知。                                                                                                 |
| 401    | `unauthorized`           | 没有会话。                                                                                                                                               |
| 403    | `cross_site`             | 会修改数据的请求没有用 `origin` 请求头写明实例的地址。                                                                                                   |
| 415    | `unsupported_media_type` | 会修改数据的请求没有带 `content-type: application/json`。                                                                                                |
| 403    | `verification_required`  | 执行需要重新验证身份的敏感操作，但最近没有验证过。调用 `POST /api/verify` 可再次确认是你本人在操作。                                                     |

以下错误码只在特定路由出现：

| 状态码 | 错误码                | 何时出现                                                      |
| ------ | --------------------- | ------------------------------------------------------------- |
| 403    | `setup_token_invalid` | 实例设置了 setup token，而注册或导入时没有提供正确的 token。  |
| 400    | `wrong_password`      | 调用 `POST /api/verify` 时密码错误。                          |
| 400    | `code_required`       | 已开启两步验证，但调用 `POST /api/verify` 时没有提供 `code`。 |
| 400    | `wrong_code`          | 调用 `POST /api/verify` 时 `code` 错误。                      |
| 429    | `verification_locked` | 调用 `POST /api/verify` 时错误次数过多，15 分钟后才能再试。   |
| 404    | `not_found`           | 没有 API Key、后端或挂载点使用地址里的 ID。                   |
| 409    | `name_taken`          | 同类项目中已有相同的名称。                                    |
| 409    | `mount_in_use`        | 有 API Key 限定只能访问该挂载点，需要先作废它。               |
| 409    | `backend_in_use`      | 仍有挂载点在使用该后端，需要先移除挂载点。                    |
| 409    | `backend_not_empty`   | 后端里还有文件，移除后端会丢失它们。                          |
| 503    | `backend_unavailable` | 后端没有响应。                                                |
| 409    | `registration_closed` | 实例已经有所有者。                                            |
| 422    | `archive_invalid`     | 导出文件无法导入，例如密钥打不开它。                          |

## 类型化客户端

`@davloom/schema` 导出所有 schema 和 `ROUTES` 表，表中记录了每条路由的请求体、查询参数和响应各用哪个 schema。类型化客户端（例如 `packages/client` 里的 Eden Treaty 客户端）可以用服务器编码响应时所用的同一批 schema 来解码响应。这两个包都没有发布到 npm，需要在本仓库的检出目录里使用。在实例自己的页面上（例如控制台），浏览器会自动带上 cookie 和 origin：

```ts
import { createApiClient, jsonRequest } from "@davloom/client";

const client = createApiClient({
  fetcher: (url, init) => fetch(url, { ...jsonRequest(init), credentials: "same-origin" }),
});
const { data, error } = await client.keys.post({ name: "Laptop", access: "read-write" });
if (error === null) console.log(data.key);
```

## 审计日志

`GET /api/audit` 按从新到旧的顺序分页返回审计日志：`limit` 取 1 到 100 条事件（默认 50 条），`before` 填上一页的 `next`。每条事件记录这些内容：操作、结果（`success`、`failure` 或 `locked`）、部署环境能获取到的客户端地址、操作对象的名称或 ID，以及发生的次数。审计日志不会包含密码、密钥、令牌或其他任何机密。被拒绝的 WebDAV 凭据按客户端地址、密钥和分钟计数，其中的密钥只显示开头几个字符，Davloom 对所有密钥都是这样显示的。事件保留 90 天，每次写入时会顺带清除已过期的事件。

```sh
curl -b jar.txt "$DAVLOOM_URL/api/audit?limit=20"

# The next page: `before` is the `next` of the answer above.
curl -b jar.txt "$DAVLOOM_URL/api/audit?limit=20&before=1795507560000.16e3b961-c30b-413c-be9f-6c0b40621f75"
```
