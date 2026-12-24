# 举手 · 校园无偿互助平台

一个可本地运行的校园互助 Web 应用：发布互助、浏览大厅、举手/加入、任务内沟通、配对后交接卡、完成确认与感谢、人工审核、举报与审计，一体完成。

> 平台只提供无偿互助信息撮合：不支付、不垫付、不抽成、不提供担保。普通内容经规则预检后公开，命中敏感规则时才转人工复核。AI 只给出草稿建议，不代替用户决定，也不代替人工审核。

## 技术栈

- Next.js 16（App Router）+ React 19 + TypeScript
- Tailwind CSS 4 + lucide-react
- SQLite（Node 内置 `node:sqlite`，WAL 模式），本地单文件持久化
- 可选：OpenAI 兼容模型接口（AI 草稿助手）、高德地图 JS API 2.0 / Web 服务

## 环境要求

- Node.js **≥ 22.13.0**（当前使用 Node 24 验证；需要内置 `node:sqlite`）
- pnpm（建议通过 `corepack enable` 启用）
- 现代浏览器；无 Key 时无需外网服务即可运行核心流程

## 快速开始

```bash
git clone https://github.com/hjiancheng/jushou-campus-aid.git
cd jushou-campus-aid
pnpm install

# 可选：需要 AI 或高德能力时再配置；不配置也能运行
cp .env.example .env.local
# 编辑 .env.local，填入你自己的 Key（真实密钥不要提交）

pnpm dev
# 打开 http://127.0.0.1:3000
```

生产模式：

```bash
pnpm build
pnpm start
```

> `pnpm start` 会再执行一次生产构建，然后以 `0.0.0.0` 启动，默认访问端口 3000。

也可以直接用 Docker：

```bash
docker compose up --build
# 需要 AI 时：AI_API_KEY=你的Key docker compose up --build
```

数据默认落在 `./data/jushou.db`（Docker 使用命名卷 `/data`）。首次启动若数据库为空，会自动写入演示数据。

## 环境变量

所有外部服务都是可选的，Key 只应放在本机的 `.env.local` 或部署平台的密钥管理中。

| 变量 | 必填 | 说明 |
| --- | --- | --- |
| `DATA_DIR` | 否 | SQLite 目录，默认 `./data` |
| `AUTO_SEED` | 否 | 空库是否写入演示数据，默认开启；`0` 关闭 |
| `COOKIE_SECURE` | 否 | HTTPS 站点设为 `true`；本机 HTTP 调试保持 `false` |
| `TRUST_PROXY` | 否 | 可信反向代理之后设为 `true` |
| `AI_API_KEY` | 否 | OpenAI 兼容模型 Key；不填时 AI 助手显式降级，不阻塞发布 |
| `AI_BASE_URL` | 否 | 默认 `https://api.deepseek.com` |
| `AI_MODEL` | 否 | 默认 `deepseek-chat` |
| `AMAP_JS_KEY` | 否 | 高德 Web 端（JS API）Key |
| `AMAP_SECURITY_CODE` | 否 | 高德 JS API 安全密钥 |
| `AMAP_WEB_KEY` | 否 | 高德 Web 服务 Key，仅服务端使用 |
| `AMAP_WEB_SECRET` | 否 | Web 服务数字签名私钥；仅在启用数字签名时需要，仅服务端使用 |
| `RESEND_API_KEY` / `RESET_EMAIL_FROM` | 否 | 找回密码邮件；不配置不影响主流程 |

未配置高德时，地图功能会回退为清晰的不可用提示和文字地点；定位、搜索和选点都是可选增强，不阻塞手动发布。完整模板见 [`.env.example`](.env.example)。

> 安全提醒：不要把 `.env.local`、`.env` 或任何真实 Key 写进源码、截图、Issue 或提交记录。若误提交过 Key，请立刻在服务商控制台撤销并重新生成。

## 演示账号

| 身份 | 账号 | 密码 | 用途 |
| --- | --- | --- | --- |
| 学生 | `2023010101` 林小满 | `Jushou2026!` | 发布求助、参与互助、审核后确认 |
| 学生 | `2023010102` 陈知远 | `Jushou2026!` | 帮手、同行者 |
| 学生 | `2023010103` 周清和 | `Jushou2026!` | 帮手、同行者 |
| 运营 | `T00001` 苏老师 | `Jushou2026!` | 审核队列、举报处理、操作日志 |

> 以上账号仅用于本地演示。公开部署前请修改初始密码，并关闭或替换演示数据。

## 主要能力

- **大厅与发现**：八大生活类别、关键词/类型/时间/排序筛选、列表与地图视图、基于本人历史类别与地点的可解释推荐理由。
- **发布互助**：举手代办（1 位帮手）与结伴同行（多人、报名截止、结束时间）；规则预检、敏感内容人工审核、定位可选、可回填地图选点；AI 多轮填表助手逐字段采纳、规则依据与本地工具校验。
- **配对与沟通**：原子名额与并发保护；配对后展示联系方式与沟通交接卡；仅任务发布者和有效参与者可读写的独立任务沟通与未读消息。
- **完成与信用**：帮手提交、发布者确认、结伴结束、感谢标签累计口碑、站内通知。
- **治理**：运营总览、待审队列、公开举报与任务内消息举报（仅展示选定消息快照）、操作日志、AI 调用/采纳观察。
- **安全基线**：scrypt 加盐密码哈希、HttpOnly Cookie 会话、对象级权限校验、Zod 输入校验、请求限流、简单规则抗规避。

## 目录结构

```text
app/            页面与 Route Handlers（学生端 / 运营端 / REST API）
components/     前端交互组件
lib/
  client/       浏览器端 API、高德适配与格式化辅助
  server/       鉴权、领域规则、SQLite、规则预检、AI、高德、限流
  shared/       类型、Zod 校验、类别、坐标、校区预设、推荐与证据摘要
public/         首页使用的界面展示图（运行所需静态资源）
scripts/        reset-db.ts：重建本地演示库
Dockerfile / docker-compose.yml  容器化部署
```

## 本地重置演示数据

```bash
pnpm db:reset
```

该命令会删除当前 `DATA_DIR` 下的 `jushou.db` 并重新写入演示种子数据；会清空你在此演示库中新建的账号、任务和消息。

## 已知边界

- 本项目定位为单实例部署的课程作品/小规模演示，SQLite 足以支撑本地与单机演示，不等同于高并发生产架构。
- 没有支付、担保、垫付、赏金或竞价排名。
- 消息通过页面轮询刷新，不是 WebSocket；未做原生 App 或微信小程序端。
- 真实模型输出质量取决于你配置的模型服务；AI 失败、超时或未配置时核心流程仍然可用。
- 高德底图、搜索与逆地理依赖高德开放平台配额和网络；未配置或不可用时优雅降级。
