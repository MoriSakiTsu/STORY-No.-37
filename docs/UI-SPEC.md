# 前端界面规格（UI Spec v2）

> v0.3 起采用「安静的编辑室」视觉：暖白纸面、墨色文字、单一青绿强调色。
> 规则：不使用渐变、发光、玻璃拟态；结构靠 1px 细线与表面层次表达。技术栈不变（Vite + React 19 + TypeScript，无 UI 框架）。

## 0. 范围

- 只允许修改 `src/**`（样式集中在 `src/styles.css`）；不新增 UI 依赖，不引入 Tailwind。
- 图标统一使用 `src/components/Icon.tsx`（线性 SVG，1.6px 描边，24 画布），不使用 emoji 或字符符号。
- 界面语言：简体中文。

## 1. 布局

```
┌──────────────┬──────────────────────────────┬──────────────┐
│ 侧栏 264px   │        聊天主区（自适应）        │ 观察台 360px │
└──────────────┴──────────────────────────────┴──────────────┘
```

- 左侧栏（`bg-rail`）：品牌、会话选择器、房间列表、底部「新建会话 / 设置」。
- 中间（`surface`）：标题栏、消息列表、输入区。
- 右侧观察台（`surface-muted`）：三个 tab（统计 / 回合日志 / 上下文预览），可折叠。
- 窄屏（<960px）侧栏与观察台变为抽屉，带遮罩；宽屏隐藏抽屉开关按钮。

## 2. 设计变量

| Token | Light | Dark |
| --- | --- | --- |
| `--bg` | `#f5f3ee` | `#171614` |
| `--bg-soft`（侧栏） | `#efede7` | `#1b1a17` |
| `--surface` | `#ffffff` | `#1f1e1b` |
| `--surface-muted` | `#faf9f6` | `#24221e` |
| `--border` / `--border-strong` | `#e3e0d8` / `#cfcbc1` | `#302d28` / `#454039` |
| `--text` / `--muted` / `--faint` | `#201f1c` / `#77716a` / `#a29c92` | `#e9e5de` / `#948d82` / `#6d675c` |
| `--accent`（青绿） | `#0b6e69` | `#4fb3ac` |
| `--primary-solid`（主按钮=墨色） | `#1b1a17` | `#e9e6df` |
| 语义色 success / warning / danger | `#2e7d46` / `#8a6100` / `#a8402f` | 对应提亮 |

字号：基础 13px；正文消息 14px/1.7；元信息 10.5–11.5px；标题 15px/650。
字体：`Segoe UI Variable Text, Segoe UI, PingFang SC, Microsoft YaHei UI`；等宽用 `Cascadia Mono, Consolas`。
圆角：控件 6px、卡片/面板 6–8px、头像圆形、对话框 10px。
深浅色：通过 `prefers-color-scheme` 自动切换，不提供手动开关。

## 3. 消息呈现

- **群聊：扁平消息行**（参考 Slack/Discord）。头像 + 名字 + 时间 + 正文，无气泡底色；GM 消息右对齐。
- **私聊：气泡**。对方白底细边框、左圆角收敛；GM 为青绿浅底。
- 系统消息：居中浅底小字。
- `meta.gmOnly` 审计消息：虚线框 + 右上角「仅 GM 可见」。
- 带 thought / actionDetail 的消息显示「查看内心 / 收起内心」文字按钮，展开为引用块。
- 角色身份通过头像的 tinted 色（`color-mix`）表达，名字统一墨色，避免整屏彩色。

## 4. 骰子判定器

- 位置：输入框左侧「骰子」按钮，点击在输入区上方弹出面板。
- 内容：骰型网格（d4/d6/d8/d10/d12/d20/d100）、个数步进（1–20）、掷骰按钮、结果卡（单项 + 合计 + 复制）、最近 5 次记录。
- 结果只显示、可复制，**不写入对话、不发送给 AI**，由 GM 自行编辑消息。
- 纯前端实现（crypto 随机），无网络请求。

## 4.5 新建会话与会话类型

- 「新建会话」按钮（侧栏、空状态、会话下拉）统一打开类型选择器：
  - **常规会话**：自由设定情境与角色；
  - **STORY NO.37**：固定剧本模式。
- STORY NO.37 向导分两步：
  1. 配置 7 名玩家（名字可留空，默认模型名；选渠道/模型/温度）；
  2. 分配七张角色卡：每张卡展示身份名 + 「仅 GM 可见」标签 + 引语，效果折叠展开；右侧下拉选择归属玩家，全部唯一分配后「确认并开始」。
- 会话标题固定为 `STORY NO.37`；聊天标题栏显示 `STORY NO.37` 模式标签；「会话设置」的角色行显示角色卡身份标签（仅 GM 可见）。
- 身份名不得出现在任何 AI 可读内容中；角色卡私聊只含引语与效果。

## 5. 组件清单

`Sidebar` `ChatHeader` `MessageList` `MessageItem` `Composer` `DicePopover` `ObserverPanel`（含 Stats/Logs/Context）`SettingsModal` `SetupModal` `DirectorModal` `Modal` `Toast` `Avatar` `Icon` `Skeleton` `TypingIndicator`。

## 6. 验收标准

- `npx tsc -p tsconfig.json --noEmit` 通过；`npx vite build` 通过。
- 主流程可用：新建会话 → 群聊发言 → 私聊 → 下一回合/自动推进/停止 → 观察台三个 tab → 骰子判定 → 设置 → 会话设置。
- 深浅色下无对比度问题；无渐变/发光；宽屏不出现抽屉开关。
