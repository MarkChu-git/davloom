# 简介

Davloom 是一个开源的 WebDAV 存储服务器，自带网页控制台。你可以让它免费运行在 Cloudflare Workers 上，无需绑定支付方式；也可以用 Docker 自托管，在 Bun 上搭配 SQLite 和任意兼容 S3 的存储（如 RustFS）。Finder、Windows 资源管理器、rclone 和其他 WebDAV 客户端都能挂载它，日常管理则在浏览器里完成。

## 它能做什么

- **WebDAV Class 1 和 2。** 完整实现 RFC 4918 的各个方法，包括 LOCK 和 UNLOCK，因此 macOS Finder、Windows 资源管理器、rclone 等客户端都能读写挂载。litmus 的全部测试套件，它都通过了。
- **专为客户端准备的 API 密钥。** 每个密钥可设为只读或读写，可以设置有效期，也能限定在某些挂载点或文件夹内。管理员密码永远不能用于 WebDAV。
- **自选存储后端。** 可以用 Cloudflare Durable Objects（免费的默认选项）、Cloudflare R2，或任何兼容 S3 的存储。挂载点会把整个后端，或其中的某个文件夹，发布在 `/dav/<mount>/`。
- **经过证明的判断逻辑。** 凡是不涉及 I/O、只负责决定结果的规则（命名空间操作、条件请求、字节范围、权限与密钥范围、名称），都用 Bend 2 编写并经过证明，实际运行的代码正是由这些已证明的代码编译而来。
- **精心打磨的控制台。** 支持英文和简体中文、浅色和深色模式，从手机到宽屏都得心应手。登录可使用两步验证和通行密钥；每次执行会销毁数据的操作之前，都会请你再次验证密码、验证器上的验证码或通行密钥。

## 整体结构

整个服务是一个应用：`/dav/*` 提供 WebDAV，`/api/*` 提供控制台所用的 API，预渲染好的控制台页面也从同一个地址送出。WebDAV 引擎接收 Web 标准的 `Request`，返回 `Response`，并且只通过端口访问存储、数据库和身份服务。每种运行环境各带自己的适配器：Workers 上是 D1 和 Durable Objects，Bun 上是 SQLite 和 S3。[架构](/docs/architecture)会逐一介绍这些组成部分。

## 接下来看什么

1. [快速开始](/docs/quickstart)：部署一个实例，并创建所有者账户。
2. [连接客户端](/docs/connect)：创建 API 密钥，把 Davloom 挂载到你的设备上。
3. [Cloudflare Workers Free](/docs/deployment/cloudflare) 或 [Docker](/docs/deployment/docker)：部署的详细步骤，以及各自的限制。
