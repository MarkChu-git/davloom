# 连接客户端

WebDAV 客户端凭 API 密钥登录，不会用到管理员密码。

## 创建 API 密钥

1. 在控制台打开 **凭据**，新建一个 API 密钥。选择只读或读写；需要的话，再设置有效期，或把它限定在某些挂载点或某个文件夹里。
2. 复制密钥。完整的密钥只显示这一次，请当场保存。

## 挂载 Davloom

在客户端里挂载 `https://<your host>/dav/`。用户名随意填写，密码处粘贴密钥即可。

| 客户端       | 方法                                                                                                                |
| ------------ | ------------------------------------------------------------------------------------------------------------------- |
| macOS Finder | “前往”→“连接服务器”（⌘K），`https://<host>` 或 `https://<host>/dav/`                                                |
| Windows      | “映射网络驱动器”，`https://<host>/dav/`                                                                             |
| rclone       | `rclone config create davloom webdav url=https://<host>/dav vendor=other user=davloom pass=$(rclone obscure <key>)` |
| Linux        | davfs2，或在文件管理器里选“连接到服务器”，地址填 `davs://<host>/dav/`                                               |

Finder 也可以只填 `https://<your host>`：根路径收到 WebDAV 的 OPTIONS 和 PROPFIND 请求时，会重定向到 `/dav/`，Finder 会自动跟随；而在浏览器里打开它，看到的仍是控制台。其他客户端，包括 rclone，请使用带 `/dav/` 的地址。

## 限制密钥能做什么

密钥可以是只读或读写，也可以限定在某些挂载点或文件夹内，所以只同步一个文件夹的客户端，永远看不到其余的内容。在 **凭据** 页撤销密钥后，所有使用它的客户端会立即失去访问权限。
