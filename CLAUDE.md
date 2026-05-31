# CLAUDE.md

本文件为 Claude Code（claude.ai/code）在本仓库中工作时提供指引。

`AGENTS.md` 是更详尽的 agent 工作指南——请先读它。本文件只补充对 Claude Code 而言最关键的部分，不重复 `AGENTS.md` 已有的内容。

## HAPI 是什么

本地优先的 AI 编码 agent 运行平台：在本地跑 Claude Code / Codex / Cursor Agent / Gemini / OpenCode，并通过 Web / PWA / Telegram Mini App 远程控制。三个组件互相通信：

```
CLI (包裹 agent) ──Socket.IO──> Hub (REST + SSE + SQLite + Telegram) ──SSE/REST──> Web (PWA)
```

- **CLI** 启动底层 agent 二进制（`claude`、`codex`、`agent`、`gemini`、`opencode`），把它们的事件桥接到 hub。CLI 通过 `rpc-register` 注册的 RPC handler 让 hub 能反向触发动作（abort、发消息、批准 permission 等）。
- **Hub** 负责持久化（`better-sqlite3`，落地在 `~/.hapi/hapi.db`），并通过 SSE（`/api/events`）广播 session / message 更新。同时也负责托管 web 资源（要么从 `web/dist` 读取，要么在 single-binary 构建时内嵌进二进制）。
- **Web** 是 React 19 + Vite + TanStack Router/Query 的 PWA；single-binary 构建会把它嵌入到 hub。

## 仓库结构

Bun workspaces：`cli`、`hub`、`web`、`shared`、`docs`、`website`。`shared` 即 `@hapi/protocol` 包，被 cli/hub/web 共同消费——通用类型、Zod schema、Socket 事件名都在这里。每个子包内的路径别名 `@/*` 指向该包的 `src/*`。

## 常用命令（在仓库根目录执行）

```bash
bun install
bun run dev                  # 同时启动 hub + web
bun run dev:hub              # 只启动 hub
bun run dev:web              # 只启动 web
bun run typecheck            # 所有包 tsc --noEmit
bun run test                 # cli + hub + web 全部测试（vitest）
bun run build                # cli + hub + web 构建
bun run build:single-exe     # 全功能单文件二进制（自动下载 tunwg、内嵌 web 资源）
bun run clean-session        # 清空 SQLite 中的 sessions（hub/scripts/cleanup-sessions.ts）
```

各子包内：

```bash
bun run --cwd cli dev                  # bun src/index.ts
bun run --cwd cli dev:local-server     # 使用 .env.dev-local-server
bun run --cwd hub start                # 类生产模式启动
```

### 运行单个测试

各处都用 Vitest。在对应子包目录下：

```bash
cd hub && bunx vitest run path/to/file.test.ts
cd hub && bunx vitest run -t "测试名片段"
cd cli && bun run tools:unpack && bunx vitest run path/to/file.test.ts   # CLI 测试必须先解包工具
```

`cli/package.json` 的 `test` 脚本会先跑 `tools:unpack` 再跑 vitest——跑全套 CLI 测试时直接 `bun run test`；只跑单个文件时，先解包一次，之后直接 `bunx vitest run`。

## 单看一个文件看不出来的架构要点

- **版本化的状态更新**：CLI 用单调递增的 version 通过 `update-metadata` / `update-state` 上报每个 session；hub 在 `sync/sessionCache.ts` 中拒绝旧版本。给 session 状态加字段时，要同时改 `shared/src/schemas.ts` 的 Zod schema 和 sessionCache 的合并逻辑。
- **RPC gateway**：CLI 通过 Socket.IO 的 `rpc-register` 注册方法；hub 通过 `hub/src/sync/rpcGateway.ts` 把 web / Telegram 的请求路由过去（注册表在 `hub/src/socket/rpcRegistry.ts`）。要新增一个 web 触发的 CLI 动作，**在 CLI 侧注册 handler、通过 gateway 调用**，不要自己另起一个 socket 事件。
- **Session 模式**：每个 session 要么是 `local`（CLI 的 TTY 是事实来源），要么是 `remote`（由 web/Telegram 驱动）。模式可以中途切换——`hub/src/socket/handlers/cli/` 下的 handler 必须两种都能处理。
- **Namespace / 多用户**：鉴权秘钥是 `CLI_API_TOKEN`。客户端追加 `:<namespace>` 来做数据隔离；hub 把 namespace 当作访问 key 的一部分。Telegram 用户按 namespace 绑定。
- **Permission modes**：`default | acceptEdits | bypassPermissions | plan`，定义在 `shared/src/modes.ts`，由 web composer 暴露、agent wrapper 强制执行。
- **Runner**：后台守护进程（`cli/src/runner/`），用户终端关掉后还能继续跑长会话；状态写在 `~/.hapi/runner.state.json`。`hapi runner start --workspace-root <path>`（可重复）开启 web `/browse` 文件树，并把 `list-directory` / `spawn-session` 限制在白名单路径里。
- **内嵌 web 资源**：`bun run build:single-exe` 会运行 `hub/scripts/generate-embedded-web-assets.ts`，产物 `hub/src/web/embeddedAssets.generated.ts` 被 gitignore。CLI 的 `#embedded-assets` 条件导入用来在 Bun 运行时与 Node stub 之间切换。
- **Relay 隧道**：`bun run download:tunwg` 会把对应平台的二进制下载到 `hub/tools/tunwg/`；当使用 `hapi hub --relay` 时由 hub 启动它（WireGuard + TLS）。

## 常见改动的入口

| 改动 | 起点 |
|---|---|
| 新的 CLI 子命令 | `cli/src/commands/`，在 `cli/src/index.ts` 注册 |
| 新的 REST 接口 | `hub/src/web/routes/`，在 `hub/src/web/index.ts` 注册 |
| 新的 Socket.IO 事件 | `hub/src/socket/handlers/cli/` + `shared/src/socket.ts` |
| 新的 web 路由 | `web/src/routes/` + `web/src/router.tsx` |
| Session 生命周期 | `hub/src/sync/sessionCache.ts`、`hub/src/sync/syncEngine.ts` |
| 消息处理 | `hub/src/sync/messageService.ts` |
| 共享类型 / schema | `shared/src/types.ts` 和 `shared/src/schemas.ts`（必须保持同步） |
| 通知 | `hub/src/notifications/`（push VAPID + Telegram） |

## 代码约定

- TypeScript 严格模式，禁止无类型代码。边界处用 Zod 做运行时校验（schema 集中在 `shared/src/schemas.ts`）。
- 4 空格缩进。
- **不做向后兼容垫片**——仓库政策是可以自由地破坏旧格式。
- 只写改动确实需要的测试，不要顺手扩大范围。
- 每个包内路径别名 `@/*`。

## 值得知道的贡献策略

`CONTRIBUTING.md` 写了一条非常规的政策：**AI 生成的 PR 只接受来自 "GPT-5.4" 模型**，且不接受 "mega PR"。如果你要把工作交付为 PR，保持 PR 聚焦，并诚实标注 AI 来源——不要把 Claude 写的代码伪装成别的。

## 运行时依赖的外部工具

- `claude`（Claude Code CLI）、`codex`、`agent`（Cursor）、`gemini`、`opencode`——只装用户当前要跑的那个 agent 对应的即可。
- 从源码构建需要 `bun`。
