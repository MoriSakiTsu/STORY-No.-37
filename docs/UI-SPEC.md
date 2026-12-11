# 前端界面规格（UI Spec）

> 本文件是前端实现的唯一依据。后端 API 已全部实现，改动以 `server/routes.ts` 为准。
> 技术栈：Vite + React 19 + TypeScript，无 UI 框架、无路由库、无 Tailwind。

## 0. 范围

- 只允许新建/修改 `src/**` 下的文件（以及必要的 `src/styles.css`）。**不要**修改 `server/`、`shared/`、`package.json`、`vite.config.ts`、`index.html`。
- 不新增 npm 依赖。只用 `react`、`react-dom`。
- 界面语言：简体中文。

## 1. 产品定位

一个实验平台：人类 GM（用户）和多名 AI 角色玩剧本杀。左侧是会话列表（一个群聊 + 每名 AI 一个私聊），中间是聊天窗口，右侧是给 GM 看的「观察台」（统计 / 回合日志 / 上下文预览）。

## 2. 布局

```
┌───────────────────────────────────────────────────────────────┐
│ 左侧栏 280px │        聊天主区（自适应）        │ 观察台 380px │
└───────────────────────────────────────────────────────────────┘
```

- 顶部：不需要额外全局 header，品牌名放在左侧栏顶部。
- 窄屏（<1100px）观察台变为抽屉/弹层；<760px 左侧栏可收起。
- 深色主题，见第 8 节设计变量。

### 2.1 左侧栏

1. 品牌区：`STORY No.37`（粗体）+ 小字 `AI 剧本杀实验场`。
2. 局选择器：显示当前局标题 + 阶段 chip；点击展开下拉，列出全部局（`GET /sessions`），底部「＋ 新建一局」。
3. 房间列表：
   - 「审判大厅」群聊项：图标/头像组、标题、未读数。
   - 分隔标签「私聊」。
   - 每名 AI：圆形色块头像（取 `character.color` 底色，显示名字首字），名字，右侧在场状态点（在场=绿色，离场=橙色，带 title），未读数；正在思考时显示转圈。
4. 底部按钮：`新建一局`（主按钮）、`设置`（模型渠道）。
5. 无局时显示引导：标题「开始一场实验」+ 说明文字 + 新建按钮。

### 2.2 聊天主区

- 标题栏：
  - 群聊：`审判大厅`；副标题 `阶段「{phase}」 · 第 {round} 轮`；右侧显示在场角色的彩色小 chip。
  - 私聊：`与 {角色名} 的私聊`；副标题显示该角色在场状态；提示「私聊内容只有你和该角色可见」。
  - 右侧操作按钮：`下一回合`（推进一位）、`自动推进`（1 轮）、`停止`（生成中可用）、`主持台`。
- 消息列表（按 seq 升序）：
  - 系统消息：居中小胶囊，浅灰底。
  - 角色消息（群聊）：左侧头像 + 名字 + 气泡；气泡名字用角色色。
  - 角色私聊消息：左侧，同角色样式。
  - GM 消息：右侧，主色气泡，名字 `GM`。
  - `meta.gmOnly === true` 的审计消息：整条虚线边框 + 右上角小标签「仅 GM 可见」。
  - AI 消息若带 `meta.thought` 或 `meta.actionDetail`：hover 出现「查看内心」小按钮，点击在该消息下方展开引用块（思考/场外行动），再次点击收起。
  - 每回合生成中：列表底部显示 `{角色名} 正在思考…` + 三点动画。
  - 新消息到达自动滚到底部（若用户已上滚则不打断，显示「回到最新」浮标）。
- 输入区：
  - 多行 textarea，自动增高（最高 160px）；Enter 发送，Shift+Enter 换行。
  - 群聊 placeholder：`以 GM 身份发言（所有在场角色可见）…`
  - 私聊 placeholder：`私聊 {角色名}（其他角色不可见）…`
  - 右侧发送按钮；发送中禁用并显示转圈。
  - 下方小字提示：群聊里离场角色看不到你的发言；私聊只有该角色可见。

### 2.3 观察台（右侧，可折叠）

Tab：`统计` / `回合日志` / `上下文预览`，右上角刷新按钮。

- 统计（`GET /sessions/:id/stats`）：每角色一行：头像、名字、在场状态、群聊条数、私聊条数、行动次数、失败次数、平均延迟（ms→s）、actions 分布 chip（用 `ACTION_LABELS`）。
- 回合日志（`GET /sessions/:id/turns/logs`）：倒序列表，每条：角色名 + 行动标签 + 延迟 + 错误红标；展开看 thought（引用块）与 raw_output（等宽 `<pre>` 可滚动）。
- 上下文预览（`GET /sessions/:id/characters/:cid/context`）：选择角色；显示「可见群聊序号」「可见私聊序号」；两段可滚动 `<pre>`（系统提示 / 用户消息），各带「复制」按钮。

## 3. 弹窗

### 3.1 设置（模型渠道）

- 渠道列表：名称、类型（OpenAI 兼容 / 模拟模型）、baseURL、默认模型、API key 掩码。
- 行内「编辑 / 测试 / 删除」。编辑保存 `PATCH /providers/:id`；apiKey 输入留空表示保持不变（显示掩码占位）。
- 测试：`POST /providers/:id/test`，成功 toast 显示返回 sample 片段，失败 toast 显示错误。
- 新增渠道：名称、类型、baseURL、apiKey、默认模型。
- 快捷填充按钮：DeepSeek（`https://api.deepseek.com`，`deepseek-chat`）、OpenAI（`https://api.openai.com/v1`，`gpt-4o-mini`）、Moonshot（`https://api.moonshot.cn/v1`，`moonshot-v1-8k`）、智谱（`https://open.bigmodel.cn/api/paas/v4`，`glm-4-flash`）、Ollama（`http://localhost:11434/v1`，`qwen2.5:7b`）。点击只填充表单，不自动提交。
- 删除被角色使用的渠道会失败：把后端 `error` 用 toast 展示。

### 3.2 新建一局

表单：
- 局标题（必填，默认 `第 N 局`）
- 公共设定（textarea，可空；placeholder：`写下本局的世界观、人物关系、案发背景。所有 AI 都会看到这段文字。`）
- 初始阶段（select，用 `PHASE_PRESETS`，默认「开场」）
- 角色列表（0~8 行，可增删）：
  - 名字（必填，默认「角色 1」「角色 2」…）
  - 模型渠道（select，来自 providers；默认选模拟模型）
  - 模型名（input，placeholder「留空使用渠道默认模型」）
  - 温度（number 0~2，默认 0.8）
  - 颜色色块（按 `CHARACTER_COLORS` 顺序自动分配，可点击切换）
- 底部按钮：`创建并开始`（POST /sessions → POST /sessions/:id/start）、`仅创建`、`取消`。
- 提交失败（重名、渠道不存在等）toast 显示后端 error。

### 3.3 主持台（Director Panel）

- 基本信息：标题、公共设定（textarea）、阶段（`PHASE_PRESETS` select + 自定义输入）→ 保存（PATCH）。
- 局状态：`开始 / 暂停 / 结束`（PATCH status）。
- 角色管理：每角色可改名字、渠道、模型、温度；在场/离场开关（PATCH presence，默认 announce=true）；移除角色（确认）。
- 添加角色（同新建一局字段）。
- 删除本局（二次确认，红色危险按钮）。

## 4. 数据流与交互

- 启动：`GET /sessions`；若无局显示引导；否则选中上次选中的局（localStorage 记录 sessionId），加载 `GET /sessions/:id`、`GET /sessions/:id/messages`、`GET /sessions/:id/turns/status`。
- 订阅 SSE：`EventSource('/api/sessions/:id/events')`，处理 `ServerEvent`：
  - `message`：按 id 去重后插入，按 seq 排序；若不在当前房间则未读 +1。
  - `character` / `session`：更新对应状态。
  - `turn-status` / `turn-start` / `turn-end`：更新生成中状态与当前角色（typing 指示）。
  - `error`：toast。
  - 断线自动重连（浏览器原生 EventSource 会重连；监听 error 显示「连接中断，重试中」状态条）。
- 切换局：关闭旧 EventSource，重置状态。
- 房间未读：`lastSeenSeq` 记在内存 + localStorage（sessionId 维度）。
- 发送消息：POST 后不要手动 append（等 SSE），避免重复；失败 toast。
- 下一回合 / 自动推进：按钮进入 loading（请求可能持续数十秒）；期间禁用 `下一回合/自动推进`，`停止` 可用；请求结束后刷新消息与统计。生成期间 GM 仍可发言。
- 所有 API 错误统一 toast（`{error}`）。

## 5. 文件结构（建议，可微调）

```
src/
  main.tsx
  App.tsx
  api.ts            // fetch 封装 + 类型化接口 + SSE 封装
  types.ts          // re-export ../../shared/types
  styles.css
  hooks/useSessionStream.ts
  components/
    Sidebar.tsx
    ChatHeader.tsx
    MessageList.tsx
    MessageItem.tsx
    Composer.tsx
    TypingIndicator.tsx
    ObserverPanel.tsx     // 3 个 tab
    SettingsModal.tsx
    SetupModal.tsx
    DirectorModal.tsx
    Modal.tsx             // 通用弹窗（ESC 关闭、遮罩点击关闭）
    Toast.tsx
    Avatar.tsx
```

## 6. 状态与类型

- 从 `../shared/types` 导入类型（注意路径：`src/components/*` → `../../shared/types`）。
- 关键类型：`SessionSummary`、`SessionDetail`、`Character`、`ChatMessage`、`ServerEvent`、`TurnStatus`、`Provider`、`SessionStats`、`TurnLog`、`ContextPreview`、`ACTION_LABELS`、`CHARACTER_COLORS`、`PHASE_PRESETS`。
- `api.ts` 暴露：`getProviders`、`createProvider`、`updateProvider`、`deleteProvider`、`testProvider`、`listSessions`、`createSession`、`getSession`、`updateSession`、`deleteSession`、`startSession`、`addCharacter`、`updateCharacter`、`removeCharacter`、`setPresence`、`listMessages`、`sendMessage`、`getTurnStatus`、`runNextTurn`、`runAutoTurns`、`cancelTurns`、`listTurnLogs`、`getStats`、`getContextPreview`、`openEventStream`。
- 统一 `request<T>(path, init)`：非 2xx 抛 `ApiError(message)`。

## 7. 视觉要求

- 深色、克制、有"审讯室/档案"气质；主色冷蓝；角色色用于头像与名字。
- 气泡圆角 14px；自己/ GM 右侧；对方左侧；系统居中。
- 字体：`system-ui, "Noto Sans SC", "Microsoft YaHei", sans-serif`。
- 动画克制：typing 三点、消息淡入 120ms、按钮 hover。
- 滚动条细、深色。
- 空状态、加载骨架、错误提示都要有。

## 8. 设计变量

```css
--bg: #0d1016;
--panel: #141922;
--panel-2: #1a2130;
--border: rgba(255,255,255,0.07);
--text: #e8edf5;
--muted: #8b97a8;
--primary: #4f8cff;
--primary-2: #3b7cff;
--green: #3ddc97;
--orange: #ffb020;
--red: #ff6b6b;
--radius: 14px;
```

## 9. 验收标准

- `npx tsc -p tsconfig.json --noEmit` 通过。
- `npx vite build` 通过。
- 所有主流程可操作：新建局 → 开始 → 群聊发言 → 私聊 → 下一回合/自动推进/停止 → 观察台三个 tab → 设置渠道 → 主持台改阶段/在场状态/删除。
- SSE 消息去重、未读数、typing 指示正确。
- 界面全中文，无英文按钮。

## 10. 参考 API

见 `server/routes.ts` 与 `shared/types.ts`（`Provider`、`SessionDetail`、`ServerEvent` 等）。所有接口前缀 `/api`。
