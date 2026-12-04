# 发布与回滚

发布以 Git 标签 `v<version>` 为准，例如 `v1.0.0`。推送标签会触发 `.github/workflows/release.yml`，发布自托管的 Docker 镜像，并创建 GitHub Release。Cloudflare 部署不依赖标签：`.github/workflows/deploy.yml` 会在每次推送到 `main` 时部署（参见 [cloudflare.md](cloudflare.md)）。

## 打标签之前

- 该提交上所有必需的检查都已通过，`.github/workflows/mutation.yml` 也已通过（PRD §11 要求发布前通过 StrykerJS）。用 `gh workflow run mutation.yml` 手动启动。
- `packages/laws/LAWS.bend` 中的每条性质都已证明（PRD §4）：`laws` 检查会运行这些证明。
- 已完成 PRD §11 规定的 macOS Finder 验收和 Cloud Free 配额检查。

在打标签之前，把这次发布的变化写进 `docs/releases/v<version>.md` 并合并。`release` 任务会把这份文件放在 GitHub Release 的最前面，其后依次是镜像摘要和 GitHub 根据拉取请求生成的说明。

然后在 `main` 的提交上打标签，并推送：

```bash
git tag -a v1.0.0 -m "Davloom v1.0.0"
git push origin v1.0.0
```

带预发布后缀的版本，例如 `v1.0.0-rc.1`，会作为 GitHub 预发布版本发布，不会更新镜像的 `latest` 标签。

## 工作流的步骤

| 任务                             | 作用                                                                                                                                                                                                                                                                                                      |
| -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `image (amd64)`, `image (arm64)` | 在每种架构的运行器上，用 Docker Buildx 构建 `deploy/docker/Dockerfile`，与 RustFS 一起启动镜像，再对它运行 `scripts/image-smoke.ts`：注册所有者、创建 API 密钥，然后执行 `scripts/smoke.ts` 中的各项检查。镜像以 `docker save` 归档的形式交给后续任务。                                                   |
| `scan (amd64)`, `scan (arm64)`   | 在不持有任何机密的任务中运行。Trivy 发现已有修复的 High 或 Critical 漏洞，或 Dockerfile 和 Compose 文件中 High 或 Critical 级别的错误配置，任务即失败；Syft 以 SPDX 和 Syft JSON 两种格式生成 SBOM；`scripts/license-check.ts` 发现许可证不在 `scripts/lib/licenses.ts` 允许范围内的 npm 包，任务即失败。 |
| `publish`                        | 仅在推送标签时运行。把已扫描的归档推送到 `ghcr.io/markchu-git/davloom`，标签为 `<version>-amd64` 和 `<version>-arm64`，再合并为 `<version>`（以及 `latest`）。随后用 GitHub Artifact Attestations 为合并后的镜像出具来源证明，并为每个平台镜像的 SBOM 出具证明。                                          |
| `release`                        | 仅在推送标签时运行。创建 GitHub Release，附上生成的说明、镜像摘要和两份 SBOM。                                                                                                                                                                                                                            |

Trivy 和 Syft 是官方发布的二进制文件，`scripts/lib/tools.ts` 按版本和 SHA-256 固定它们，并通过 `bun scripts/tool.ts` 运行，不依赖任何第三方 action。拉取请求只要改动了镜像、镜像相关脚本或工作流，就会运行 `image` 和 `scan` 任务，但不会发布任何内容。

这些步骤也可以在本地运行：

```bash
docker buildx build --load -f deploy/docker/Dockerfile -t davloom:local .
deploy/docker/smoke.sh davloom:local
docker save davloom:local -o image.tar
bun scripts/tool.ts trivy image --input image.tar --scanners vuln --severity HIGH,CRITICAL --ignore-unfixed --exit-code 1
bun scripts/tool.ts trivy config --severity HIGH,CRITICAL --exit-code 1 deploy/docker
bun scripts/tool.ts syft scan docker-archive:image.tar -o syft-json=sbom.syft.json
bun scripts/license-check.ts sbom.syft.json
```

许可证检查拒绝的包，要么换掉这个依赖，要么审查它的许可证。只有当该许可证确实允许 Davloom 发布这个包时，才把它加入 `scripts/lib/licenses.ts` 的 `ALLOWED`，并在拉取请求中说明理由。Trivy 报告的漏洞，应通过更新依赖或基础镜像的摘要来修复，不要忽略。

## 检查已发布的镜像

```bash
gh attestation verify oci://ghcr.io/markchu-git/davloom:v1.0.0 --repo MarkChu-git/davloom
gh attestation verify oci://ghcr.io/markchu-git/davloom:v1.0.0 --repo MarkChu-git/davloom \
  --predicate-type https://spdx.dev/Document/v2.3
```

第一条命令会显示镜像由哪次工作流运行、基于哪个提交构建；第二条会显示为该镜像出具证明的 SBOM。

## 回滚

### Docker

Davloom 的数据库迁移只能向前，不能撤回。新版本迁移过的数据库，旧版本写入后就无法再被新版本读取；旧版本面对更新的数据库结构，也可能出错。因此回滚时要把数据恢复到旧版本最后见到的状态：

1. 停止 Davloom：`docker compose -f deploy/docker/compose.yaml stop davloom`。
2. 如果要退出的版本执行过迁移（它的发布说明会列出 `packages/database/drizzle` 下的变更），就用升级前的备份恢复 `davloom-data` 卷，卷里有 `davloom.sqlite`。没有备份时，请保留新版本并向前修复：新版本能读取所有旧数据库（`tests/integration/compat/upgrade/` 测试了每一组旧的迁移）。
3. 在 `compose.yaml` 中按摘要固定上一个版本的镜像（摘要见该版本的发布说明）：把 `davloom` 服务的 `build:` 部分替换为 `image: ghcr.io/markchu-git/davloom@sha256:<digest>`。
4. 重新启动：`docker compose -f deploy/docker/compose.yaml up -d davloom`，再运行 `DAVLOOM_SMOKE_KEY=<a Read/Write key> bun scripts/smoke.ts <its address>`。

兼容 S3 的存储中的文件无需回滚：任何发布都没有改变文件的存储方式。

每次升级前都要备份。先停止 Davloom，卷名以 `docker volume ls` 的输出为准，例如 `docker_davloom-data`：

```bash
docker run --rm -v <volume>:/data -v "$PWD":/backup busybox tar czf /backup/davloom-data.tgz -C /data .
```

### Cloudflare Workers

Worker 可以回滚到更早的版本，D1 Time Travel 可以把数据库恢复到过去任意一分钟的状态：Workers 免费套餐可回溯最近 7 天，付费套餐可回溯 30 天。

```bash
cd apps/api
bunx --bun wrangler deployments list          # the versions and when each was deployed
bunx --bun wrangler rollback <version-id>     # serve an earlier version again
# Only when the version being left applied a D1 migration:
bunx --bun wrangler d1 time-travel restore davloom --timestamp=<RFC 3339 time before the deploy>
```

`wrangler rollback` 只回退 Worker 的代码，D1 和 Durable Objects 里的数据保持不变。如果新版本迁移过 D1，就用 time travel 把它恢复到那次部署之前的时间点，注意这会同时丢失此后写入的所有记录。最后回退 `main` 上的提交，否则下一次推送到 `main` 会再次部署新版本。
