# 调研参考与借鉴说明

> 立项时对现有开源项目做了检索，用于确认技术路线与交互范式。以下记录**我们看过什么、借鉴了什么、没有直接复用任何代码**。

## 参考项目

| 项目 | 方向 | 借鉴点 |
| --- | --- | --- |
| [Zewang0217/ai-jubensha](https://github.com/Zewang0217/ai-jubensha) | Spring Boot + React 的 AI 剧本杀，多 Agent + RAG 记忆 | 角色分工（扮演/校验/摘要）与"剧本大纲/角色配置"的数据划分思路 |
| [ScottishFold007/ai-murder-mystery](https://github.com/ScottishFold007/ai-murder-mystery) | React + FastAPI 多 LLM 剧本杀，含证物系统 | 多 LLM 渠道抽象、证物/线索作为一等公民的界面组织 |
| [Rookiecoder-jsjs/Murder-Mystery-Game-Agentscope](https://github.com/Rookiecoder-jsjs/Murder-Mystery-Game-Agentscope) | 基于 AgentScope 的 AI 剧本杀 | 游戏流程管理（自我介绍→讨论→投票）与角色 Agent 的拆分 |
| [Coprexist/Copree](https://github.com/Coprexist/Copree) | 开源 AI 群聊框架（AIsChat） | "AI 有自主状态/记忆，群里自主互动"的产品直觉 |
| [SillyTavern — Group Chats](https://docs.sillytavern.app/usage/core-concepts/groupchats/) | 多角色群聊 | Talkativeness（发言倾向）与回复顺序策略；角色信息按发言者切换注入的思路 |
| [AG2 / AutoGen GroupChat](https://docs.ag2.ai/0.13.4/docs/user-guide/advanced-concepts/groupchat/groupchat/) | 多 Agent 群聊编排 | GroupChatManager 选下一个发言者、受约束的发言转移（speaker transitions） |
| [Stanford Generative Agents / AI Town](https://github.com/joonspk-research/generative_agents) | 生成式智能体社会模拟 | 记忆流 + 反思 + 计划的分层记忆思想（仅路线图借鉴） |

## 我们明确采用的设计

1. **回合制 + 导演（GM）控制**：对齐真人剧本杀的节奏，也避免 AI 之间无限刷屏。AutoGen 的"选下一个发言者"更自由，但实验需要可重复的节奏，因此默认轮转、GM 可手动干预。
2. **渠道即信息边界**：把"群聊/私聊"当作权限而不是 UI 分区，所有可见性在服务端上下文构建时强制。
3. **行动协议文本化**：不依赖厂商 function calling，保证异构渠道可混跑。
4. **GM 观察台**：参考 AI 剧本杀项目的"复盘/日志"思路，做成常驻侧栏，并把"模型实际看到的提示词"暴露出来。

## 明确没有借用的部分

- 不引入 LangChain / AgentScope / AutoGen 等重框架：本项目的多智能体编排很薄（顺序回合 + 主持人），自研更可控，也便于精确控制提示词。
- 不复用其代码（许可证各异），仅借鉴概念与交互。

## 检索关键词（可复现）

`AI 剧本杀 github`、`multi-agent roleplay chat`、`AI murder mystery agents`、`SillyTavern group chat presence`、`AG2 GroupChat speaker selection`、`generative agents AI town`。
