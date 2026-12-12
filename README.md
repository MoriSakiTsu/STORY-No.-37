# STORY No.37

> 本地运行的多模型对话实验台：一个群聊，每个 AI 一个与 GM 的私聊，观察不同模型在同一套规则下会怎么说话、隐瞒与行动。

许可证：GPL-3.0。

## 这是什么

市面上的 AI 对话产品很多，但很难观察「模型作为社会参与者」的行为：谁主动开口、谁在隐瞒、谁会私下找主持人试探、谁在离场后假装自己还在场。这个项目把这些行为放进一个持续的多人群聊里，并把协议与可见性做成可验证的机制。

它最初用「剧本杀」作为比喻起步，但本身不绑定任何具体玩法：GM 设定情境与阶段，AI 角色自由对话、私下行动、离场与回场，规则由 GM 掌握。

几条刻意坚持的设计：

- **不给任何角色写人设提示词。** 角色只有名字和本会话的公共设定。我们想看的是模型最底层的反应，而不是被"你是一位冷静的侦探"这类描述引导出来的表演。
- **上下文真实统一。** 每个 AI 只有一份视角：群聊看到什么、私聊说过什么，实时合并进同一个上下文。它不会因为切换频道而"失忆"。
- **离场即失明，由服务器强制。** AI 离开现场后，群聊消息在构建上下文时就被过滤掉，不靠提示词自觉；它也不可能假装自己听到了。
- **行动是协议，不是散文。** 每回合 AI 必须输出一个 JSON 动作（发言 / 私聊 / 沉默 / 离场 / 回场），服务器校验、重试、审计。
- **桌面应用，不是网页。** Windows 下是一个独立安装的应用，双击即开；数据与密钥都留在本机。

![主界面](docs/screenshots/main.png)

> 群聊采用扁平消息行（只有私聊使用气泡）；右侧观察台能看到每个角色的动作分布，点击 AI 消息上的「查看内心」可以读到它本回合的 thought。

![骰子判定](docs/screenshots/dice.png)

> 输入框左侧的骰子判定器：支持 d4/d6/d8/d10/d12/d20/d100 与个数设置。结果只在本地面板显示、可复制，**不会自动发送给 AI**——由 GM 决定如何写进消息。

![上下文预览](docs/screenshots/context-preview.png)

> 「上下文预览」把某个 AI 本回合真实收到的 system + user 消息原样展示出来：可见群聊序号里缺了离场期间的记录，私聊消息则与群聊交错在同一份记录里。

![深色模式](docs/screenshots/dark.png)

> 跟随系统深浅色；深色主题为中性暖黑，不使用紫色或渐变。

![安卓客户端](docs/screenshots/mobile-home.png)

> 安卓客户端（v0.5.0 起）：本机离线运行，不需要电脑。QQ 式会话列表 → 全屏聊天页，底部三标签（对话 / 观察 / 我的）。

## 功能

- 桌面应用（Electron + Windows 安装包 / 免安装），后端与数据都在本地。
- **安卓客户端**（Capacitor）：本机离线独立运行，内置完整后端引擎（SQLite + 回合引擎），数据存在手机上；界面为移动端重新设计。
- **两种会话类型**：常规会话（自由设定情境）与 **STORY NO.37** 固定剧本模式（7 名玩家 + 角色卡）。
- 群聊 + 每个 AI 的私聊；同一角色的两个渠道上下文实时统一。
- 在场机制：GM 或 AI 自己都可以让角色离场 / 回场；离场期间的群聊对它是不可见的。
- 回合推进：GM 可「下一回合」、自动推进若干轮、随时停止；阶段可随时切换并广播给所有角色。
- 多模型混战：任意 OpenAI 兼容渠道（DeepSeek / OpenAI / Moonshot / 智谱 / Ollama / 中转站…），每个角色单独配置模型、温度、最大 token。
- 不预置角色名：名字留空时自动使用模型名，也可自己命名。
- 内置骰子判定：支持常见骰型与个数，结果仅本地面板显示、可复制，不会自动发送给 AI；系统提示词告知 AI 骰子存在，但要求它在需要判定时私聊 GM。
- 观察台：动作统计、每回合的 thought / 原始输出 / 延迟、以及**任意角色本回合实际收到的完整提示词**。
- 数据全本地：SQLite（用户数据目录），API key 只存在本机、界面上只显示掩码。

## 安装与运行

### 桌面版（推荐）

需要 Node.js 24+ 与 npm 才能构建；打包后的应用运行时不依赖 Node。

```bash
npm install
npm run electron:dev     # 开发模式启动桌面应用
```

打包 Windows 安装程序（输出到 `release/`）：

```bash
npm run dist:win
```

或者构建绿色版（免安装、不需要临时目录解压，推荐）：

```bash
npm run dist:zip     # release/STORY-No.37-<版本>-win-x64.zip
npm run dist:dir     # release/win-unpacked/，可直接运行 STORY No.37.exe
```

> ⚠️ 如果项目目录被打上了 Windows 的 **Low 强制完整性标签**（DSH 等沙箱化开发工具的
> workspace-write 模式会这样），构建出的 exe 会继承该标签，Chromium 拒绝启动，
> 表现为双击无反应、无任何报错。**首次在本机运行前，请右键「以管理员身份运行」仓库根目录的
> `fix-labels.bat`**（一次性，会把整个仓库树的标签重置为 Medium）。之后构建的产物即可直接双击。

**首次运行提示**：应用未做代码签名，Windows SmartScreen 会提示"未知发布者"，点「更多信息 → 仍要运行」即可。

**常见问题**

- **双击后无反应、无报错、闪退**：几乎可以确定是 **Low 强制完整性标签** 问题（DSH workspace-write 模式的副作用，详见 [deepseek-harness #11193](https://github.com/deepseek-ai/deepseek-harness/discussions/11193)）。Chromium 拒绝从 Low 标签的 exe 启动，崩在第一行代码之前，所以没有任何报错。**解决**：右键「以管理员身份运行」`fix-labels.bat`，然后重新构建或直接运行已有产物。
- `Error writing temporary file. Make sure your temp folder is valid.`：这是自解压便携版在往 `%TEMP%`（通常在 C 盘）解压时空间不足。改用绿色版（zip）解压到剩余空间较大的磁盘后直接运行即可。
- 数据目录想放到别处：设置环境变量 `STORY37_DATA_DIR`（例如 `E:\Story37Data`）再启动即可；否则默认在 `%APPDATA%/STORY No.37/data`。
- 安装器（NSIS）在打包过程中会把内容写入系统临时目录，C 盘剩余空间太少时会构建失败；构建前请留出 1GB 以上空间。

安装包为 NSIS 安装器；数据存放在 `%APPDATA%/STORY No.37/data`。

### 浏览器开发模式

改前端界面时用这个更快（Vite 热更新）：

```bash
npm run dev              # 前端 http://localhost:5173，API 在 8787
```

### 仅服务端

```bash
npm start                # 需要先 npm run build；API 与页面都在 http://127.0.0.1:8787
```

其他命令：

```bash
npm run typecheck        # 类型检查
npm test                 # 可见性引擎 + 动作协议解析单元测试
npm run smoke            # 启动真实服务实例跑端到端流程
npm run build:server     # 把后端打包成可独立运行的 dist/server/index.cjs
```

## 使用流程

1. 打开应用 →「设置」添加模型渠道（任意 OpenAI 兼容接口，如 DeepSeek / OpenAI / Ollama）。
2. 「新建会话」：选择类型——**常规会话**（自由设定情境）或 **STORY NO.37**（固定剧本模式）。
   - 常规会话：填写标题与公共设定，添加 2~8 个角色，选渠道/模型/温度；名字留空即用模型名。
   - STORY NO.37：配置 7 名玩家 → 分配七张角色卡 → 确认开始（详见下方章节）。
3. 在「群聊」里以 GM 身份发言；点「下一回合」让当前角色行动，或「自动推进」让一轮角色依次行动。
4. 点左侧任意角色进入私聊，单独问话、给线索、裁决它的场外行动。
5. 右侧「观察台」看统计、每回合内心独白与原始输出；「上下文预览」能看到某个 AI 此刻真实看到的一切（含离场过滤结果）。
6. 「会话设置」里可以改阶段、手动让角色离场/回场、增删角色、结束或删除会话。

## STORY NO.37 模式

「新建会话」→ 选择类型：

![新建会话类型选择](docs/screenshots/story37-chooser.png)

选择 **STORY NO.37** 后进入两步向导：

1. **配置 7 名玩家**：每名玩家选模型渠道/模型/温度，名字可留空（默认模型名）。
2. **分配七张角色卡**：七张卡（神使、护卫、观测者、开拓者、蔚蓝、猩红、窃贼）逐张选择归属玩家，全部分配完成后「确认并开始」。

![STORY NO.37 角色卡分配](docs/screenshots/story37-cards.png)

确认开始后，系统按剧本顺序自动发送：

1. 群聊开场：醒来、失忆、纯白房屋与七个房间的描述；
2. 每名玩家私聊：角色卡——`忽然，脑中传来一道声音` + 引语 + 效果，**不包含身份名**；
3. 群聊公告：目标、迷宫探索规则与开局情报；
4. 每名玩家私聊：一次向 GM 提问的机会。

![STORY NO.37 开局群聊](docs/screenshots/story37-opened.png)

之后不会自动推进 AI 回合，由 GM 主持。**身份名只出现在 GM 界面**（向导与「会话设置」的角色卡标签），AI 能拿到的只有角色卡描述。需要 1d6 等判定时用输入框旁的骰子面板，掷骰后由 GM 编辑成叙事发给 AI。

![STORY NO.37 角色卡私聊](docs/screenshots/story37-card-message.png)

## 核心机制

### 统一上下文

每个 AI 的上下文由三部分组成，实时重建：

1. 协议提示词（身份、信息边界、渠道、在场规则、动作协议、行为准则、当前状态）；
2. 可见对话记录（群聊 + 该角色与 GM 的私聊，按时间顺序交错，带序号）；
3. 本回合指令（重复关键状态 + 要求输出 JSON）。

详见 [`docs/PROMPT-DESIGN.md`](docs/PROMPT-DESIGN.md)。

### 在场与可见性

- 每条消息有全局递增的 `seq`；每次在场状态变化写一条 `presence_events`（记录从哪个 seq 生效）。
- 群聊消息对角色可见的条件：该消息发出时角色在场。**离场之后的消息永远不会进入它的上下文**，回场后也不会补看。
- 阶段切换等 `global` 系统消息例外，所有角色可见。
- 私聊消息只对「GM + 该角色」可见；标记 `gmOnly` 的协议错误 / 场外备注只给 GM 看，不污染 AI 上下文。

算法与数据结构见 [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)。

### 动作协议

```json
{
  "thought": "内心判断，只有 GM 能看到",
  "action": "speak_group | speak_private | stay_silent | leave_scene | enter_scene",
  "content": "说出口的话（speak_* 必填）",
  "action_detail": "可选：向 GM 说明的场外行动 / 待裁决事项"
}
```

服务器会：剥离 Markdown 代码块与前后闲聊 → 校验字段与语义（例如离场者不能群聊发言）→ 不合规则带着纠正提示重试一次 → 仍不合规则记为一次失败动作并私聊通知 GM（不打断整局）。

### 骰子判定

- 骰子完全在客户端运行（crypto 安全随机），不经过服务器，也不会写入对话。
- GM 掷骰后自行决定如何描述结果，再把编辑好的话发给 AI。
- 系统提示词会告诉 AI「本场有骰子判定，但你不能自己掷，需要时请私聊 GM 说明判定」，AI 不会编造随机结果。

### 回合调度

默认「主持式」：按角色顺序轮转，每人一次为一轮。GM 决定何时推进；也可自动连播若干轮并随时中止。这样实验节奏可控，也避免 AI 之间无限互相复读。

## 桌面版架构

```
Electron 主进程 ── 启动窗口，加载 http://127.0.0.1:<随机端口>/
     │
     └─ 子进程（Electron 自带 Node）── dist/server/index.cjs（Express + SQLite）
                                          └─ 托管 dist/web（React 构建产物）
```

- 后端用 esbuild 打包成单文件 `dist/server/index.cjs`，不依赖 node_modules。
- 端口随机分配，数据目录通过 `DATA_DIR` 指向系统用户数据目录，前端静态目录通过 `WEB_DIST` 指定。
- 关闭窗口即结束子进程；同一时间只允许一个实例运行。

## 项目结构

```
electron/             桌面壳（Electron 主进程）
mobile/               安卓客户端（Capacitor + React，内置本机后端引擎）
server/               后端（Express + node:sqlite）
  engine/             可见性引擎、动作协议、回合引擎、SSE
  prompts/            协议提示词与上下文组装
  llm/                OpenAI 兼容调用（模拟模型仅用于自动化测试）
  routes.ts           REST API
src/                  桌面前端（React + Vite）
shared/types.ts       前后端共享类型
shared/dice.ts        骰子判定逻辑（桌面与移动端共用）
shared/story37.ts     STORY NO.37 角色卡与开局文本
scripts/              打包/冒烟脚本
test/                 单元测试
docs/                 设计文档
data/                 开发模式下的数据目录（已 gitignore）
```

## 文档

- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)：数据模型、可见性算法、回合流程、API、桌面架构。
- [`docs/PROMPT-DESIGN.md`](docs/PROMPT-DESIGN.md)：协议提示词的设计理由、边界情形与已知局限。
- [`docs/UI-SPEC.md`](docs/UI-SPEC.md)：界面规格。
- [`docs/REFERENCES.md`](docs/REFERENCES.md)：调研过的开源项目与借鉴点。

## 安卓客户端

安卓版是**本机离线的独立应用**：不需要电脑，模型渠道、会话与全部数据都保存在手机上，直接调用各家模型 API。兼容方式如下：

- 整个后端引擎（可见性、动作协议、回合调度、提示词、SQLite 存储）原样复用 `server/` 的代码，通过浏览器垫片跑在 App 内（SQLite 用 sql.js WASM，数据落 IndexedDB）；
- 界面为移动端重新设计，而非桌面版的缩放。

界面：

- **会话列表**（QQ 式）：群聊 + 每个 AI 的私聊，未读角标、在场状态点、模型名、正在输入提示；
- **全屏聊天页**：顶部主持条（阶段 / 下一回合 / 自动 1 轮 / 停止），右侧「…」里是阶段切换、在场设置与结束本局；
- **骰子**：输入框左侧按钮打开底部弹层，结果仅本地显示，可复制后自行写进消息；
- **观察台**：统计 / 回合日志 / 上下文预览三个分页；
- **我的**：运行模式、当前会话、模型渠道增删改与测试、新建会话；
- 首次使用引导、系统深色模式、刘海安全区、硬件返回键逐层回退。

| 会话列表 | 群聊 | 骰子 | 观察台 |
|---|---|---|---|
| ![](docs/screenshots/mobile-home.png) | ![](docs/screenshots/mobile-local-chat.png) | ![](docs/screenshots/mobile-dice.png) | ![](docs/screenshots/mobile-observe.png) |

### 使用方式

![首次使用引导](docs/screenshots/mobile-onboarding.png)

1. 安装 APK，打开即用（首次启动会初始化本机数据库）。
2. 在「我的 → 模型渠道」添加一个 OpenAI 兼容接口（DeepSeek / OpenAI / 中转站 / Ollama 等）。
3. 「对话 → 新建会话」开局，所有操作与桌面端一致。

数据保存在应用私有存储里（IndexedDB），卸载应用会一并删除。

### 可选：连接电脑端

如果电脑上已经开着一局，也可以让手机连过去远程主持/观察：在「我的 → 运行模式 → 连接电脑端」填写桌面端的局域网地址（`http://电脑IP:8787`，桌面端需以 `HOST=0.0.0.0 npm start` 启动）。这只是额外用法，默认的本机模式不需要电脑。

### 构建 APK

需要 JDK 21+ 与 Android SDK（platform 35 / build-tools 36）。

```bash
cd mobile
npm install
npm run apk
# 产物：mobile/android/app/build/outputs/apk/debug/app-debug.apk
```

也可以打开 Android Studio 直接运行/打包（`mobile/android`）。仅改界面时可先用浏览器验证（本机引擎同样跑在浏览器里）：

```bash
cd mobile && npm run dev      # 浏览器访问 http://localhost:5273，用手机视口模拟
```

## 路线图

- [x] Android 本机离线客户端（Capacitor + 内置引擎）。
- [ ] 流式输出与逐 token 展示。
- [ ] 长会话上下文压缩：事件摘要 + 角色自写记忆。
- [ ] 实验数据导出（JSONL）与多会话对比面板。
- [ ] 导演 AI（自动 GM）作为可选模式。

> 游戏规则类功能（线索卡、投票等）暂不内置——当前框架只做纯对话，后续按需逐步添加。

## 提交规范

- 小改动直接提交，标题带分类前缀：`feat：` / `fix：` / `docs：` / `refactor：` / `chore：`，描述保持简短。
- 重大改动（数据结构、提示词协议、核心交互）先写好说明，由作者审阅后手动提交。
