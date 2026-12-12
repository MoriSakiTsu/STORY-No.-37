# 架构设计

## 总览

```
React (Vite)  ──REST + SSE──  Express (Node 24)
   │                                │
   └ Android 客户端（Capacitor）     │
      └ 同一套 REST + SSE ───────────┘
                                    │
                     ┌──────────────┼───────────────┐
                     │              │               │
               回合引擎        可见性引擎       提示词组装
               engine/turn.ts  engine/context.ts prompts/
                     │
                LLM 网关 (OpenAI 兼容)
                     │
                  SQLite (node:sqlite)
```

单进程、单用户、本地运行。没有登录体系；API key 存本地库，仅服务端读取，前端只能看到掩码。

## 客户端形态

- **桌面版**：Electron 外壳 + 本地 Express 服务 + 内置前端，开箱即用。
- **安卓版**：Capacitor WebView **本机离线应用**，不依赖电脑。整个 `server/` 引擎被搬进 App：
  - `express` → `mobile/src/lib/engine/express-shim.ts`（最小路由/请求响应实现，含错误中间件与 SSE 流）；
  - `node:sqlite` → `mobile/src/lib/engine/sqlite-shim.ts`（sql.js WASM 实现 `DatabaseSync` 子集，数据整体导出到 IndexedDB 持久化）；
  - `node:fs` / `node:path` / `node:url` / `node:crypto` → `mobile/src/lib/engine/node-shims.ts`；
  - `process` 全局对象在导入服务端模块前注入。
  这样 `server/routes.ts`、`engine/*`、`prompts/*` 与桌面端**是同一份代码**，行为天然一致，桌面端新增路由移动端自动获得。
- 请求不再走 HTTP：`api.ts` 在本机模式下直接调用进程内路由（`localDispatch`），SSE 用进程内事件流（`LocalEventSource`）实现，前端游戏状态机无感知。
- 移动端与桌面端共享：`shared/types.ts`（数据契约）、`shared/dice.ts`（骰子判定）、`shared/story37.ts`（角色卡与开局文本）。界面各自实现，移动端交互独立设计（会话列表→全屏聊天页、底部标签栏、底部弹层）。
- **可选**的服务器模式：`api.ts` 检测 `mode === 'server'` 时走原来的 `fetch` + `EventSource`（服务端已加 CORS），用于「电脑上开一局、手机远程继续」。默认仍是本机模式。
- 模型调用：本机模式下 App 直接用 WebView 的 `fetch` 请求各家的 OpenAI 兼容接口；Capacitor 开启 `CapacitorHttp` 原生 HTTP 插件以绕过 WebView CORS 限制。

## 数据模型

| 表 | 作用 | 关键字段 |
| --- | --- | --- |
| `providers` | 模型渠道 | `kind`（openai-compatible；mock 仅测试环境使用）、`base_url`、`api_key`、`default_model` |
| `sessions` | 一局游戏 | `phase`、`status`、`kind`（regular / story37）、`round`、`turn_index`、`turn_order`(JSON)、`next_seq` |
| `characters` | 玩家角色 | `provider_id`、`model`、`temperature`、`max_tokens`、`present`、`location`、`color`、`card_key`（STORY NO.37 角色卡） |
| `messages` | 消息 | `seq`（会话内递增）、`channel`(group/private)、`private_with`、`sender_type`、`meta`(JSON) |
| `presence_events` | 在场时间线 | `character_id`、`seq`、`present`、`location` |
| `turn_logs` | 回合审计 | `action`、`thought`、`raw_output`、`error`、`latency_ms` |

设计要点：

- **消息序号 `seq` 是可见性的时间轴。** 每条消息、每次在场状态变化都锚定在 `seq` 上。
- **`presence_events.seq` 表示"从该序号开始生效"**：转场时取当前 `next_seq`，随后追加的广播消息恰好落在同一序号。
- `messages.meta` 保存 `action` / `thought` / `actionDetail` / `global` / `gmOnly` / `error`，均为 GM 侧审计信息，**不会**进入其他角色的上下文（`gmOnly` 连本人上下文也不进）。

## 可见性算法

```
可见(角色 c, 消息 m):
  m.channel == group:
     m 是 global 系统消息            → 可见
     否则 → 取 c 的 presence_events 中 seq <= m.seq 的最后一条，present 为真才可见
  m.channel == private:
     m.private_with == c.id 且 m.meta.gmOnly != true → 可见
```

关键性质：

1. 离场期间及之后发生的群聊消息，不会出现在该角色的上下文中；回场后也不会补看。
2. 离场者的「离开现场」广播对它自己不可见（它已经不在场），对现场其他人可见。
3. 系统阶段公告（`meta.global`）对所有角色可见，用于保证"世界状态"同步。
4. `gmOnly` 的审计消息（协议失败、场外行动备注）只出现在 GM 界面，不污染角色上下文。

实现：`server/engine/context.ts`（`presenceAt` / `computeVisible`）。测试：`test/visibility.test.ts`。

## 上下文组装

`buildCharacterContext` 每次回合重建：

1. `buildSystemPrompt`：协议 + 身份 + 信息边界 + 渠道 + 在场规则 + 行动协议 + 行为准则 + 当前局势（阶段、轮次、在场名单、公共设定）。
2. 可见消息 → 文本记录（`[#seq] 【群聊】名字：内容`，自己的消息标记为"你"）。
3. `buildTurnPrompt`：重复关键状态 + 要求只输出一个 JSON。
4. 长度控制：超过约 24k 字符时从最新往前截断，并在开头注明省略。

私聊消息与群聊消息**交错在同一个记录里**，这是"两个频道上下文实时统一"的实现方式——模型看到的是一份完整的人生，而不是两个割裂的会话。

## 回合流程

```
POST /turns/next 或 /turns/auto
  → active.set(sessionId) 互斥
  → buildContext(character)
  → chatComplete(provider, model, temperature, maxTokens)
  → parseAction（容错 JSON 提取 + zod 校验）
  → validateSemantics（离场不能群聊等）
  → 失败：带纠正提示重试 1 次（网络错误也退避重试 1 次）
  → applyAction：写消息 / 改在场状态 / 广播 SSE / 写 turn_logs
  → sessions.advanceTurn：turnIndex+1，回绕则 round+1
  → 广播 session + turn-end
```

- 同一会话同一时间只允许一个生成任务（`409`），自动推进可被 `POST /turns/cancel` 中止（AbortController 透传到 fetch）。
- 自动推进默认一轮（N 个角色各行动一次），可指定轮数，上限保护避免刷屏。
- 单回合失败不致命：记录 `turn_logs`、Private 通知 GM、按沉默处理并继续。

## SSE 事件

`GET /api/sessions/:id/events`：

| `type` | 含义 |
| --- | --- |
| `message` | 新消息（含 GM、角色、系统、审计） |
| `character` | 角色信息变化（在场状态等） |
| `session` | 会话信息变化（阶段、轮次、状态） |
| `turn-start` / `turn-end` / `turn-status` | 生成进度与 typing 指示 |
| `error` | 服务端错误提示 |

前端按 `message.id` 去重；未读按房间跟踪 `lastSeenSeq`。

## 桌面版（Electron）

```
Electron 主进程（electron/main.cjs）
  ├─ 选一个空闲端口
  ├─ spawn 子进程：<electron 可执行文件> --experimental-sqlite? dist/server/index.cjs
  │     env: PORT / HOST=127.0.0.1 / DATA_DIR(用户数据目录) / WEB_DIST(前端构建产物)
  └─ 轮询 /api/health 就绪后，BrowserWindow 加载 http://127.0.0.1:<端口>/
```

- 后端通过 `scripts/build-server.mjs`（esbuild）打包成单文件 `dist/server/index.cjs`，Express 与依赖全部内联，不依赖 `node_modules`。
- `node:sqlite` 在部分 Node 版本仍是实验特性：主进程探测一次，必要时给子进程加 `--experimental-sqlite`。
- 主进程通过 `ELECTRON_RUN_AS_NODE=1` 让同一个可执行文件以 Node 模式运行后端，因此打包后不需要额外安装 Node。
- 数据目录固定为系统用户数据目录（如 Windows 下 `%APPDATA%/STORY No.37/data`），与安装目录分离。
- 打包由 electron-builder 完成（`npm run dist:win`），输出 NSIS 安装器到 `release/`。
- 未来 Android 客户端可直接复用同一套 HTTP + SSE API（连接到局域网内的桌面实例或自建服务端）。

## 配置项（环境变量）

| 变量 | 默认 | 说明 |
| --- | --- | --- |
| `PORT` | `8787` | 监听端口（桌面版自动分配空闲端口） |
| `HOST` | `127.0.0.1` | 监听地址，改成 `0.0.0.0` 可供局域网设备访问 |
| `DATA_DIR` | `<仓库>/data` | SQLite 数据目录 |
| `WEB_DIST` | `<仓库>/dist/web` | 前端构建产物目录（桌面版指向应用内资源） |
| `APP_ROOT` | 自动推断 | 覆盖仓库根目录推断 |
| `TURN_TIMEOUT_MS` | `120000` | 单个 AI 回合超时 |

## STORY NO.37 模式

- 数据：`sessions.kind = 'story37'`；`characters.card_key` 保存七张角色卡之一，`shared/story37.ts` 是角色卡与开局文本的唯一来源。
- 创建校验（`POST /sessions`）：`kind=story37` 时必须正好 7 名角色，角色卡 key 有效且互不重复。
- 开局（`POST /sessions/:id/story37/start`）按固定顺序写入消息，然后置为 `running`：
  1. 群聊开场（GM）；
  2. 7 条角色卡私聊（GM → 各角色，只含引语与效果）；
  3. 群聊公告（GM）；
  4. 7 条提问机会私聊（GM → 各角色）。
- **身份隔离**：身份名只出现在 GM 界面（向导、会话设置的角色卡标签）。发给 AI 的角色卡消息由 `buildCardMessage(card)` 生成，只拼接 quote 与 effect，绝不包含 identity；该不变量有单元测试与端到端测试断言保护。
- 开局后不自动推进回合；GM 手动点「下一回合」。

## 骰子判定

- 纯前端功能（`src/lib/dice.ts` + `src/components/DicePopover.tsx`）：`crypto.getRandomValues` + 拒绝采样，保证均匀分布；不经过服务器、不写数据库、不自动发送给 AI。
- 系统提示词（`server/prompts/systemPrompt.ts` 第五节）告诉 AI 骰子存在，但要求它只能私聊 GM 请求判定，不能自行掷骰或编造结果。
- GM 掷骰后自行编辑措辞，作为普通消息发给 AI；AI 感知不到"这是骰子结果"，只看到叙述。

## 提示词与协议

见 [`PROMPT-DESIGN.md`](PROMPT-DESIGN.md)。要点：协议提示词里没有任何人设；把"该不该说、在哪说、是否在场"留给模型判断，把"能不能看到"交给服务器强制；"看到什么"由 GM 描述，模型不得自行补充剧情。

## 扩展点

- **游戏规则插件**：目前阶段/线索/投票由 GM 主持。若要自动化，可在 `server/engine/` 下新增规则模块，监听 `message` 与 `turn-end` 事件，写入系统消息（`meta.global`）或私聊线索。
- **更多行动类型**：在 `shared/types.ts` 的 `AiActionName` 与 `server/engine/protocol.ts` 同步新增，并在提示词的协议段补充含义；`applyAction` 增加处理分支。
- **导演 AI**：用一个不参与扮演的模型读全量消息，产出阶段推进与线索投放建议，GM 一键采纳。
- **实验导出**：`turn_logs` + `messages` 已包含完整实验数据，可按会话导出 JSONL。

## 已知局限

- 上下文未做摘要压缩，长会话会逼近 24k 字符截断线；早期信息会丢失（截断时明确提示）。
- 未流式输出：单个回合期间 UI 只显示 typing。
- 消息可见性只在"构建上下文"时判定，因此**中途改变在场状态不会篡改历史消息**，历史按当时状态解释。
- 单用户单机，无鉴权；不要直接把端口暴露到公网。
