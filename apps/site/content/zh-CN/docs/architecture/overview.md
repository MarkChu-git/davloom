# 架构

Davloom 采用六边形架构 (Hexagonal Architecture)：协议引擎和应用服务只通过端口 (Port) 访问存储、数据库和身份认证，每个运行时再为这些端口提供适配器 (Adapter)。

```dot
digraph {
  rankdir=TB
  clients [label="Clients\nFinder, rclone, …", shape=ellipse]
  browser [label="Browser\nDashboard", shape=ellipse]
  subgraph cluster_app {
    label="apps/api (Elysia)"
    dav [label="/dav/*\nWebDAV + Basic (API Key)"]
    api [label="/api/*\nREST + session cookie"]
    auth [label="Better Auth\n/api/auth/*"]
  }
  engine [label="packages/webdav\nprotocol engine\nRequest → Response"]
  core [label="packages/core\nMounts, key scopes,\nservices (Effect)", color=accent]
  laws [label="packages/laws\nBend 2 decisions, proven", color=success]
  subgraph cluster_adapters {
    label="Adapters"
    storage [label="packages/storage\nDurable Objects, S3, R2", shape=cylinder]
    database [label="packages/database\nDrizzle on D1 and Bun SQLite", shape=cylinder]
    authpkg [label="packages/auth\nBetter Auth"]
  }
  clients -> dav
  browser -> api
  browser -> auth [style=dashed]
  dav -> engine -> core
  api -> core
  auth -> authpkg
  core -> laws [label="decides with"]
  core -> storage [label="Storage Port"]
  core -> database
}
```

## 请求

WebDAV 请求先到达 `apps/api/src/app.ts`，由它校验凭据：凭据要么是作为 Basic 密码发送的 API 密钥（读取一次 D1，缓存 30 秒），要么是控制台的会话，并带有请求头 `X-Davloom-Dashboard: 1`。校验通过后，它把请求交给 `packages/webdav` 中的引擎，同时传入三样东西：命名空间（每个挂载点是一个顶层集合）、锁存储和 `authorize` 函数。引擎解析请求，求值 `If` 请求头和各个条件请求头，检查锁，再调用存储端口。`authorize` 向已证明的策略确认：密钥的访问级别和范围是否允许对目标执行该方法；对 COPY 和 MOVE，还要确认是否允许写入目标位置。

## 存储

存储端口 (`packages/core/src/storage.ts`) 把存储抽象成一棵树，提供这些操作：stat、列出、按范围读取、写入流、创建集合、删除、复制、移动、dead property 和用量。操作以返回值报告结果，不抛出异常，因此同一个接口可以直接跨越 Workers RPC。每个适配器先从自己的存储中收集事实，再交给 `packages/laws/src/transfer.bend` 中已证明的决策来判定结果，所以各个存储后端对同一请求给出相同的答案，顺序也一致。`packages/core/src/testing/storage-contract.ts` 中的存储契约，用场景表和随机操作序列，把每个适配器与内存中的参考实现逐一对照。

- **Durable Objects**：每个存储后端对应一个对象。条目按 id 组成树，所以移动只需改写一行；内容分成 1 MiB 的块，存在各自的行里；每个操作都在一个 SQLite 事务中提交。
- **对象存储 (S3、R2)**：文件对应一个键，集合对应一个以 `/` 结尾的标记键，没有标记的文件夹同样算作集合。移动先复制再删除，所以中途失败也不会丢文件。dead property 保存在 `dav_properties` 表中。

单个请求中，复制或移动涉及的条目数有固定上限：Durable Objects 的复制为 1,000（移动只改写一行，因此不设上限），R2 为 400，Workers 上的 S3 为 30，Bun 上的 S3 为 1,000。Workers 上的 S3 之所以只有 30，是因为它的请求，连同请求本身的 head 和列出操作，都计入免费套餐的 50 次子请求。在对象存储上，被请求覆盖的目标条目也计入上限。超出上限的请求不会改动任何数据，而是返回 403 和一句简短的说明（性质 `limit_exact`）。

在对象存储上移动集合时，目标位置会先记录在属性存储 (Property Store) 中。记录的路径以 `..` 开头，而任何条目的路径都不会这样开头，所以客户端既读不到、也写不了它，复制整棵树时也不会带上它。引擎先写入这条记录，再移动源的属性并删除源，源删除后丢弃记录；删除源的过程中，记录同样会被丢弃。如果删除中途停止，所有文件都已在目标中，其中一部分仍留在源里。客户端重试这次移动时（客户端默认发送 `Overwrite: T`），引擎会找到这条记录并接着执行：把剩下的内容连同属性复制到目标上，再删除源，而不会替换目标和已经移过去的文件（性质 `resume_into_collection` 和 `resume_needs_journal`）。

## 已证明的决策

`packages/laws` 存放 Bend 2 模块：`LAWS.bend` 写明各项性质，`PROOF.bend` 给出对应的证明。`bun run laws:check` 会用 `bend PROOF.bend` 和 `bend PROOF.bend --verdict` 两种方式检查这些证明。TypeScript 包通过带类型的封装调用编译后的模块 (`src/compiled/*.mjs`)，fast-check 和表格测试再对照独立的参照实现，检查编译后的代码。

## 运行时

| 组成   | Cloudflare Workers               | Bun (Docker)                        |
| ------ | -------------------------------- | ----------------------------------- |
| 入口   | `apps/api/src/entry.workers.ts`  | `apps/api/src/entry.bun.ts`         |
| 记录   | D1                               | Bun SQLite，位于 `DAVLOOM_DATA_DIR` |
| 存储   | Durable Objects；S3；带绑定的 R2 | 兼容 S3 的存储                      |
| 控制台 | Workers 静态资源                 | 由 `apps/web/dist/client` 提供      |
