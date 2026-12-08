# 部署指南

Davloom 有两种运行方式：一是放在 Cloudflare 免费套餐（Cloudflare Workers）上，不需要自备服务器；二是用 Docker 跑在你自己掌控的机器上。无论哪种，你得到的控制台（管理 Davloom 的网页应用）和 WebDAV 地址都完全一样。

## 用按钮部署到 Cloudflare Workers

1. 打开 [Davloom 仓库](https://github.com/MarkChu-git/davloom)，点击 **Deploy to Cloudflare**。Cloudflare 会把仓库复制到你的 GitHub 或 GitLab 账户，并在你的账户里创建 Worker（应用本身），以及它的 D1 数据库和 Durable Objects（存储）。
2. 设置密钥 `DAVLOOM_SECRET`：至少 32 个随机字节，比如用 `openssl rand -base64 48` 生成。
3. 等部署完成即可。

想知道按钮背后的每一步，以及之后如何绑定自己的域名，请看[按钮做了什么](/docs/deployment/cloudflare#deploy-with-the-button)。

## Docker

```bash
git clone https://github.com/MarkChu-git/davloom.git && cd davloom
# Create deploy/docker/.env first: the Docker guide shows how.
docker compose -f deploy/docker/compose.yaml up -d
```

随后 Davloom 就会在 `http://localhost:3000` 上线，RustFS（存放文件的存储服务器）与它并肩运行；镜像由仓库直接构建。[Docker](/docs/deployment/docker) 一页还讲了 `.env` 文件怎么写、如何换用其他兼容 S3 的存储，以及怎样放在 HTTPS 之后运行。

## 手动部署到 Cloudflare Workers

在仓库的克隆目录里，用 Bun 和 Wrangler（Cloudflare 的命令行工具）依次完成：创建 D1 数据库、应用迁移、部署，最后设置密钥。具体命令和免费套餐的限制，见[部署到 Cloudflare](/docs/deployment/cloudflare#deploy-by-hand)。

## 创建所有者账户

不论用哪种方式部署，部署完请立刻打开控制台创建账户。第一个账户就是所有者；账户一旦建立，注册入口便对其他人关闭。

下一步：[连接你的设备](/docs/connect)。
