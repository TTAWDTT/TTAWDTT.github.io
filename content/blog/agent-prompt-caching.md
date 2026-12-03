---
date: 2026-12-04
category: Agent
tags: Agent, Prompt Caching, 上下文工程, Harness
---

# Agent 的 Prompt Caching：从前缀物理到 Harness 编排

在单轮对话里，模型请求的账单和首字延迟（TTFT）主要由问题长度与生成长度决定。进入多轮工具调用的长程 Coding Agent 后，请求形态发生根本变化。每一轮调用都会携带完整的系统提示词、工具定义、仓库规范和不断累积的历史轨迹，单轮真正新增的增量往往只有几百个 token。如果前序 KV 状态无法跨轮复用，第 50 轮推理就必须重新计算前 49 轮的全部内容，成本与延迟随之呈二次方膨胀。

FreeInference 项目在 2026 年 10 月公布了跨越 16 周、覆盖 13 种生产级 Agent Harness、包含 12,002 个会话与 1,186,582 次真实请求的追踪数据，总计 2,090 亿输入 token [1]。其中人类交互式 Agent 会话的中位单次请求输入已达 129.1K token，是 SWE-Bench 轨迹中位数（25.4K token）的 5.1 倍，而单轮净增未缓存输入约 500 token，输出仅约 200 token。在主流 1:10:50 的缓存读、未命中输入与输出定价比例下，缓存输入占全部 token 的 97.4%，同时贡献了总账单的 72.9%，输出部分仅占 9.7% [1]。

这组数据说明，Prompt Caching 已经从推理服务端的账单折扣演变为直接塑形 Agent Harness 内部数据结构的一级架构约束。系统提示词如何切分、工具定义放在哪一层、实时时间与工作区状态从哪里注入、上下文触顶时如何压缩、子智能体如何继承父会话状态，都会沿着前缀匹配规则立刻兑现为真实账单与交互延迟。

此文沿着四个层次展开：先梳理长程 Agent 的缓存经济学与前缀匹配的底层物理边界，再对照主流推理引擎和模型提供商的缓存契约，随后重点拆解八种生产级 Agent Harness 的精确上下文排列顺序与工程取舍，最后讨论中段裁剪悖论、生产代码中的静默失效模式，以及多智能体与非前缀 KV 复用的前沿方向。

## 一、长程 Agent 的账单结构：缓存命中率成为第一指标

多项 2025 至 2026 年的实证研究从不同口径指向同一结论：长程 Agent 的边际经济模型由**前缀复用率**和**交互轮数**主导，单次工具输出体量与模型生成长度只占次要权重。

1. **轮数比单轮观察体量更具决定性**。TurnCost（2026 年 10 月）对 600 条 Open-SWE 轨迹做了细粒度成本归因，实测 98.1% 至 99.0% 的输入 token 来自缓存读取；若仍按未缓存平价模型估算，会高估实际花费 7.1 倍 [2]。对数总成本回归显示，交互轮数单独解释了 $R^2 = 0.844$ 的成本方差，平均工具观察长度仅解释 $R^2 = 0.040$ [2]。同一批实验还暴露出一个常见误区：在会话中途把简单步骤路由给单价更低的小模型，在 50% 的配置下反而推高总成本，因为切换底模会直接丢失既有的十万级前缀缓存，新模型不得不按全价冷启动重算历史 [2]。
2. **极端输入输出比与延迟收益边界**。Manus 团队公开的生产统计显示，单个完整任务平均触发约 50 次工具调用，输入与输出 token 之比高达 100:1；在 Claude Sonnet 上，缓存读取价格（0.30 美元/百万 token）与未命中输入价格（3.00 美元/百万 token）相差 10 倍，缓存命中率直接决定了单位经济模型能否成立 [3]。PwC 的 *Don't Break the Cache*（2026 年 1 月）在 500 余条 DeepResearch Bench 长会话上对比了主流提供商的缓存收益，测得整体降本 41% 至 80%（GPT-5.2 降低 79.6%，Claude Sonnet 4.5 降低 78.5%，GPT-4o 降低 45.9%，Gemini 2.5 Pro 降低 41.4%），TTFT 缩短 13% 至 31% [4]。不过该研究也记录了例外：GPT-4o 在全量上下文缓存策略下，TTFT 反而回退了 8.8%，说明缓存边界与节点路由如果不匹配，全量缓存并不无条件降低延迟 [4]。
3. **时间衰减与前缀漂移是真实吞吐杀手**。FreeInference 的时间间隔统计显示，人类用户一旦停顿 15 至 30 分钟，会话的缓存命中率便跌至约 58%；闲置超过 1 小时则跌至 18% [1]。从服务端资源视角看，15 分钟的 KV 保留窗口已能覆盖绝大部分跨轮复用收益，强行拉长到 24 小时则需要 25.6 倍的显存与内存容量 [1]。比自然过期更具破坏性的是 Harness 主动改写前缀：样本中有 56% 的会话在运行途中修改过既有历史上下文，其中 20.3% 直接重写过系统提示词 [1]。

## 二、前缀匹配的物理约束与推理契约

在拆解具体 Harness 的上下文布局之前，先明确底层 Transformer 推理机制与云端 API 对缓存施加的硬性边界。

### 1. 严格前缀匹配的三个底层机制与分词陷阱

在标准解码器仅（Decoder-only）架构中，两次请求只有从第 1 个 token 起**逐位完全一致**，已计算的 Key/Value 矩阵才能直接复用。这一硬约束由三个底层机制共同决定：

- **因果自注意力的跨层级联**。第 1 层每个位置仅依赖当前 token 嵌入，但从第 $\ell \ge 2$ 层起，位置 $j$ 的隐状态依赖 $[1, j]$ 全部前序位置的注意力加权。只要位置 $i$ 发生 1 个 token 的改动，所有 $j > i$ 位置在第 2 层及之后的 Key 与 Value 向量都会级联偏移，原有张量全部失效。
- **位置编码的绝对索引绑定**。采用旋转位置编码（RoPE）的模型会按绝对位置索引旋转 Key 与 Query。即便中段文本一字未改，只要前方插入或删除 1 个 token，整段文本的索引全部平移，原有 KV 矩阵对应的旋转角随之失效。
- **拼接处的伪 Attention Sink**。自回归模型习惯把大量注意力权重汇聚在序列起始的少量 token 上（Attention Sinks）。若强行拼接两段独立预计算的 KV 状态，第二段原本的起始高权重会在序列中部制造异常的注意力吸收点，导致后续生成质量明显退化。

字符层还潜藏着**BPE 分词边界合并陷阱**。缓存校验以 token ID 序列为基准。如果在一段固定前缀末尾紧贴追加空格、换行或标点，BPE 分词器可能把前缀最后一个 token 与新增字符合并成一个新 token ID。文本对比看起来前文一字未动，实际前缀在最后一个边界 token 上已经失配。因此，在系统提示词、工具块和消息分段之间保持固定的结构分隔符与明确换行，是防止边界吞并的基本防线。

### 2. 推理引擎的底层组织方式

服务端推理引擎决定了 KV 如何在显存、主机内存与多机集群间索引和驱逐，这些实现细节直接决定了上层 API 契约的形态。

- **SGLang RadixAttention 与 HiCache**。SGLang 用单 token 粒度的基数树（Radix Tree）管理所有活跃与历史前缀，按叶节点 LRU 回收显存，并配合最长前缀优先调度把共享前缀的请求聚合到同一批次。其 HiCache 扩展进一步将 KV 组织为 GPU 显存（L1）、主机内存（L2）和分布式存储（L3）三级分层缓存，在高复用场景下最高可带来 15.5 倍吞吐提升 [5]。
- **vLLM Automatic Prefix Caching（APC）**。vLLM 在 PagedAttention 固定物理块之上建立父链哈希（parent-chained block hashing）：每个块的哈希值同时绑定本块全部 token 与前驱块的哈希值 [6]。这种设计支持 O(1) 块查表，但也意味着块内任意 1 个 token 变动都会让该块与全部后继块失效，且不足一整块的尾部余数无法落入共享块。
- **Mooncake 与 NVIDIA Dynamo**。面对超长上下文集群，Mooncake（FAST 2025 Best Paper）采用以 KVCache 为中心的预填充与解码分离架构（Disaggregated PD），将跨节点空闲主机内存与 SSD 聚合为 RDMA 缓存池，解除缓存容量与单卡显存的耦合 [7]。NVIDIA Dynamo 在控制面引入 KV-Aware Router、NIXL 高速传输层与 KVBM 块管理器，路由阶段实时感知各推理实例持有的块前缀分布，尽量将同一会话粘滞到热节点 [8]。

### 3. 主流模型提供商的缓存契约对照

不同 API 提供商的缓存顺序、最小粒度、计费倍率、TTL 口径与隐藏失效触发器差异很大。同一套 Harness 换用不同后端时，必须对照各自契约重新审视上下文装配。

| 提供商 | 匹配顺序与边界控制 | 最小阈值与粒度 | 计费倍率与 TTL | 典型隐藏失效陷阱 |
| --- | --- | --- | --- | --- |
| **Anthropic** [9] | 严格 `tools -> system -> messages`；4 个显式断点，20 块回溯，2026 年支持自动缓存 | 512 至 4,096 token（依模型档位） | 5 分钟写 1.25 倍，1 小时写 2.0 倍；读 0.1 倍（新旗舰降至 0.05 倍或 0.025 倍） | TTL 从**请求开始时刻**起算；改 `tool_choice`、图片或 `thinking.budget_tokens` 击穿 `messages`；改 `tools`、自适应 `effort` 或 `speed` 击穿全部 |
| **OpenAI（GPT-4o 至 5.5）** [10] | 全自动前缀匹配；通过 `prompt_cache_key` 引导实例粘性 | 最小 1,024 token，按 128 token 步长递增匹配 | 免费写入，读取折扣；内存常规保留约 5 至 10 分钟 | 单一 `prompt_cache_key` 超过约 15 次/分钟会触发路由溢出，分散到冷节点 |
| **OpenAI（GPT-5.6 / 6.1 / 6.2+）** [10] | 显式与自动结合，最多 4 个写断点、80 个匹配断点，无 20 块回溯上限 | 同上，Responses API 保留推理项可提升 40% 至 80% 缓存利用率 | 30 分钟写 1.25 倍，12 小时写 2.5 倍；读 0.1 倍或 0.05 倍 | **GPT-6.2 顶层 `instructions` 陷阱**：服务端将该字段拼接到 `input` 之后且排除在缓存外，稳定系统提示必须前置为 `developer` 消息 |
| **Google Gemini** [11] | 隐式自动前缀 + 显式缓存资源对象（`cachedContents`）双轨 | 隐式阈值：2.5 Flash 1,024 token，2.5 Pro 2,048 token | 隐式免费写入，2.5 系列读享 90% 折扣；显式按小时收存储费（2.5 Pro 达 4.50 美元/百万 token/小时） | 低频短会话误用显式缓存时，按小时计费的存储费会超过省下的推理费 |
| **DeepSeek** [12] | 全自动磁盘级前缀缓存（依托 MLA 压缩 KV 体积） | 64 token 块粒度 | 写入无加价，读取大幅折扣 | 2026 年引入滑动窗口注意力（SWA）后，需与持久化前缀单元完全一致才能命中 |
| **Qwen / OpenRouter** [13][14] | Qwen 提供隐式与显式双轨；OpenRouter 在网关层提供 Sticky Routing | 依上游模型与分块规则 | Qwen 隐式读 0.2 倍，显式写 1.25 倍 / 读 0.1 倍 | 多供应商网关若关闭粘性路由，跨机房轮询会持续击穿缓存 |

综合以上契约，上下文编排有一条明确的总原则：**所有组件必须按变化频率从低到高单调排列**。跨用户全局不变的内容居首，项目级静态规范次之，单会话初始化参数再次之，每轮增量消息、工具观察和临时状态提醒压在最末尾。

但在真实 Agent Harness 中，五组工程需求会直接挑战这条原则：工具需要按需加载，工作模式需要在规划与执行之间切换，时间和编辑器状态每轮都在更新，长会话终究会撞上窗口上限，并发子智能体需要隔离或共享语境。主流生产 Harness 在这五组冲突上作出了八种截然不同的取舍。

## 三、八种生产级 Harness 的上下文排列顺序与缓存取舍

先将八套生产系统的前缀编排、动态治理与核心取舍横向对照，再逐一展开源码级细节。

| Harness | 上下文顺序与缓存边界 | 动态状态与工具治理 | 压缩方案与核心取舍 |
| --- | --- | --- | --- |
| **Claude Code** [15] | `Tools -> System -> CLAUDE.md -> Session -> Messages`（三层梯度） | `<system-reminder>` 追加消息流；`defer_loading` + Tool Search；Plan Mode 做成固定工具 | Cache-Safe Forking 复用父前缀；禁止主循环中途切小模型 |
| **Manus** [3] | `System -> Fixed Tools -> Append-only JSON Log -> todo.md` | 剔除秒级时间、确定性 JSON 键序、保留失败日志；**Mask, Don't Remove** 解码掩码 | 文件系统可逆卸载 + 尾部复述 `todo.md`；以全量工具体积换零失效 |
| **OpenAI Codex CLI** [16] | `System -> Sorted Tools -> Instructions -> Input[perm -> dev -> AGENTS+Skills -> env -> turns]` | 稳定排序防 `HashMap` 漂移；忽略 MCP 热变更；尾部追加时间与切模增量块 | `/responses/compact`；线程级 key 保长会话粘性，但多会话启动共享仅约 55% |
| **Cursor** [17][18] | `Core Tools (-60%) -> System (-66%) -> [BP] -> Phantom User -> Turns` | Skills/Subagents/环境移入断点后幽灵消息；MCP 落盘按需发现（-46.9% token） | 压缩附完整历史文件路径；冷未命中 -20%、总成本 -7%，略增发现步数 |
| **OpenCode** [19] | `System -> Code Mode -> MCP/Skill -> AGENTS.md -> Date/<env> -> Session -> Turns` | GPT-6.2 前置 `developer` 角色；工具描述剥离动态年份；嵌套规则尾部追加 | 复用父前缀 + 后台 TTL 预压缩；跨提供商适配复杂且头部日期有跨日风险 |
| **Cline / Roo Code** [20] | `System [BP1] -> Turns（末两条用户消息滚动 [BP2][BP3]）` | 用户消息末尾附 `<environment_details>`（毫秒 UTC、标签页、花费） | v4.1.x 曾因切模式改系统、工具循环断点停滞与独立摘要器触发多次重算回归 |
| **Aider** [21] | `system -> examples [BP1] -> readonly -> repo map [BP2] -> done -> chat_files [BP3] -> cur -> reminder` | 开启 `--cache-prompts` 自动锁定 `--map-refresh=files`；尾部 `reminder` | `--cache-keepalive-pings` 续期 5 分钟 TTL；牺牲仓图实时刷新换文件段稳定命中 |
| **Factory** [22] | `Static Prefix -> Anchored Summary -> Recent Suffix` | 保持静态头不变；摘要结构化为 Intent / Artifact Trail / Breadcrumbs | **双阈值迟滞**：触及 $T_{\max}$ 压至 $T_{\text{retained}}$，消除单阈值高频压缩震荡 |

### 1. Claude Code：三层稳定性梯度、延迟工具装载与 Cache-Safe Forking

Claude Code 团队把 Prompt Caching 放在架构设计的首位，请求上下文按复用跨度严格递减排列 [15]：

```text
[1] Core Tools + Deferred Stubs      # 全局跨会话共享
[2] Static System Prompt             # 全局跨会话共享
[3] CLAUDE.md / Project Rules        # 项目级共享
[4] Session Context (branch, cwd)    # 单会话固定
[5] Messages + Tool Results          # 纯追加（含 <system-reminder>）
```

围绕这套分层，Claude Code 做了四项彼此咬合的工程取舍：

- **用消息流 `<system-reminder>` 替代改写系统提示词**。工作区文件修改、后台任务完成、当前日期或策略切换等动态信息都不会回写到 `[2]` 的系统提示词，而是封装成 `<system-reminder>` 块追加进下一条 `user` 消息或 `tool_result`。Anthropic 官方测算指出，在 100K token 的长会话中，原地修改系统提示词引发的全量重算开销是尾部追加提醒的 25 倍至 50 倍 [9][15]。
- **把模式切换做成工具，不触碰顶层系统与工具列表**。进入或退出 Plan Mode 时，Harness 不在请求体里隐藏写文件工具，也不改写头部提示，而是直接把 `EnterPlanMode` 与 `ExitPlanMode` 设计为常驻固定工具。模式变更作为普通工具调用留在 `[5]` 的历史流里，`[1]` 至 `[4]` 纹丝不动 [15]。
- **用 `defer_loading: true` 与 Tool Search 化解 MCP 膨胀**。当用户接入大量 MCP 服务时，完整工具 Schema 往往高达约 77K token；如果按需往顶层 `tools` 数组里动态增删，则每次增删都会击穿整个对话前缀。Claude Code 在顶层 `tools` 中只保留核心工具和轻量存根（初始占用从约 77K token 降至约 8.7K token，降幅 85%），搜索命中后通过 `tool_reference` 内联进工具返回消息中，兼顾前缀体量与稳定性 [15]。
- **拒绝主循环中途切小模型，并用 Cache-Safe Forking 完成压缩**。当主会话在 Opus 上已经预热了数万 token 缓存，即便当前一步推理简单，也不临时切换到 Haiku，因为冷启动重算整段历史的代价高于继续按 0.1 倍单价读取 Opus 缓存。同样，上下文触顶压缩时不另启一套独立摘要提示词，而是精确复用父会话的完整前缀并在尾部追加压缩指令与输出预算（Cache-Safe Forking），直接以缓存读价完成摘要 [15]。

### 2. Manus：纯追加确定性日志、状态机掩码与可逆卸载

Manus 面向平均 50 轮工具调用、100:1 输入输出比的通用代理场景，上下文布局将**前缀不可变性**推向了严格形态 [3]：

```text
[1] Static System Prompt               # 剔除秒级/分钟级动态时间戳
[2] Full Fixed Tool Definitions        # 整个任务周期内固定不变
[3] Append-only JSON Action/Obs Log    # 确定性键序序列化，保留失败记录
[4] todo.md Recitation                 # 随进度持续复述于尾部
```

这套布局由三个关键取舍支撑：

- **确定性序列化与保留失败轨迹**。字典迭代顺序在不同运行时或重组过程中可能发生隐性变化，Manus 强制工具调用与观察结果按确定性 JSON 键序序列化，杜绝字节级漂移。同时，工具报错与失败尝试保留在 `[3]` 中不做回删，既避免破坏中段前缀，也让模型直接看见失败证据以减少重复试错 [3]。
- **Mask, Don't Remove（掩码替代移除）**。通用 Agent 在网页浏览、终端执行与任务规划间频繁切换。若按阶段动态裁剪 `tools` 列表，每次状态跃迁都会触发全量重算。Manus 让全部工具定义常驻 `[2]`，采用 `browser_`、`shell_` 等一致命名前缀分组，再通过响应预填（response prefill）与推理层状态机在解码 logits 阶段屏蔽当前禁止的前缀。阶段约束得以严格执行，KV 前缀始终保持完整 [3]。
- **文件系统可逆卸载与尾部复述**。面对冗长的网页正文或大文件输出，Manus 采用可恢复卸载策略：移出正文内容，同时保留原始 URL 或本地文件路径，需要时可随时回读。与此同时，把计划文件 `todo.md` 持续复写到上下文最末尾，既将当前目标拉回注意力活跃区，又免去了原地改写前段计划的代价 [3]。

### 3. OpenAI Codex CLI：严格静态前缀与 `prompt_cache_key` 粒度的两难

OpenAI 开源的 Codex CLI（`openai/codex`）基于 Responses API，在源码 `prompt_caching.rs` 中固化了一套非常规整的前缀装配链路 [16]：

```text
Top-Level Payload:
  [1] Server System Prompt
  [2] Sorted Tools                   # 稳定排序，运行期冻结 MCP 变更
  [3] Base Instructions
Input Array:
  [4] <permissions instructions>     # role: developer
  [5] developer_instructions         # role: developer
  [6] AGENTS.md + Skills             # role: user
  [7] <environment_context>          # role: user
  [8] Turns + Append-only Deltas     # 尾部追加时间/切模提醒
```

Codex CLI 的演进记录暴露了两类典型的一线取舍：

- **语言级非确定性与动态协议冻结**。早期版本里，Rust `HashMap` 的随机哈希种子导致每轮生成的 `tools` 数组顺序漂移，PR #2611 通过显式稳定排序才修复了这一隐蔽击穿。面对 MCP 的 `tools/list_changed` 通知，Codex CLI 在会话运行期间选择直接忽略，明确放弃运行期工具热更新以锁定静态前缀。时间推进与模型切换同样不修改 `[1]` 至 `[7]`，统一作为 `<current_time_reminder>` 与 `<model_switch>` 追加到 `[8]` 末尾，历史紧缩则交由服务端 `/responses/compact` 端点处理 [16]。
- **`prompt_cache_key` 在会话内粘性与跨会话共享之间的矛盾**。OpenAI 路由层依据 `prompt_cache_key` 将相似前缀粘滞到同一推理节点。Codex CLI 默认按单个线程生成独立的 `prompt_cache_key`，保护长会话免受高频并发触发溢出路由（超过约 15 req/min）的冲击。但 Issue #21796 揭示了硬币的另一面：当开发者在同一仓库连续开启多个短会话时，这些会话共享长达 11,749 token 的完全一致启动前缀（系统、工具、`AGENTS.md`、技能与环境），却因为线程级 key 彼此隔离而分散到不同节点，跨会话启动命中率仅约 55%。这是**单会话硬粘性**与**多会话池化共享**之间的直接权衡。

### 4. Cursor：薄静态头、“幽灵用户消息”与动态上下文发现

Cursor 在 2026 年的上下文重构中选择了另一种切分思路：把一切项目级、用户自定义与环境相关的易变指令从 `system` 里剥离出去，构造出跨全球用户高度同构的极薄静态头 [17][18]：

```text
[1] Static Core Tools                  # 较旧版精简 60%
[2] Trimmed System Prompt              # 较旧版精简 66%
    --- [Explicit Cache Breakpoint] ---
[3] Phantom User Message               # Skills、Subagents、当前工作区环境
[4] Conversation Turns & Tool Calls
```

把技能、子智能体声明与环境摘要放进显式断点之后的“幽灵用户消息（phantom user message）”，使不同用户在不同仓库里也能共享完全一致的 `[1] + [2]` 公共缓存。Cursor 公布的线上评测显示，这一结构重排使冷缓存未命中率下降了 20%，总 token 成本下降了 7% [17]。

在 MCP 与历史压缩上，Cursor 全面转向**动态上下文发现（Dynamic Context Discovery）**：将 MCP 工具说明按服务落盘为本地目录文件，只在上下文保留轻量索引，由模型按需读取，使含 MCP 的会话平均 token 消耗下降 46.9% [18]；上下文压缩时不在摘要里塞满历史细节，而是附上完整聊天记录文件路径供后续按需检索 [18]。相应的代价是交互步数略有增加，模型在首次调用陌生 MCP 或回查早期细节时需要额外执行一轮文件读取。

### 5. OpenCode：多提供商适配陷阱与后台 TTL 预压缩

支持多模型后端的开源 Coding Agent OpenCode（`anomalyco/opencode`）的上下文排列，集中体现了“跨厂商协议差异”对缓存工程的放大效应 [19]：

```text
[1] Agent / Provider System Prompt
[2] Code Mode Instructions
[3] MCP / Skill Instructions
[4] Root AGENTS.md
[5] Date & <env>
[6] Session Instructions
[7] Conversation Turns               # 嵌套 AGENTS.md 与指令更新尾部追加
```

OpenCode 的公开提交记录留下了两起极具警示价值的真实故障：

- **GPT-6.2 顶层 `instructions` 陷阱（PR #64542）**。接入 OpenAI Responses API 的 GPT-6.2 时，OpenCode 最初沿用惯例将系统提示放入顶层 `instructions` 字段，结果该模型在服务端将 `instructions` 拼接到 `input` 之后且不纳入缓存前缀，实测每轮前缀命中数跌至 `0 / 9,637`。PR #64542 将系统提示前移为 `input` 数组的首条 `developer` 消息后，单次改动便把命中恢复至 `9,632 / 9,663`。
- **跨年零点击穿全网工具缓存（Issue #62548）**。其内置 `websearch` 工具描述中写入了 `new Date().getFullYear()`。这个字段在一年中的 364 天保持静止，却在跨年零点瞬间击穿全部活跃用户的工具前缀。为了防止中途访问子目录或编辑规范文件时改写 `[4]`，OpenCode 将子目录嵌套 `AGENTS.md` 与编辑后产生的 `instruction update` 统一改为向 `[7]` 尾部追加。

压缩层面，OpenCode 同样复用父会话前缀生成摘要，并引入带 TTL 检查的后台预压缩：当会话接近上下文阈值且缓存尚未过期时提前在后台完成摘要，避免拖到缓存自然过期后同时承受窗口溢出与冷启动全价重算。

### 6. Cline / Roo Code：滚动三断点与实时 IDE 状态的脆弱边界

IDE 插件形态的 Cline 与 Roo Code（`RooCodeInc/Roo-Code`）需要高频同步编辑器状态（打开标签页、光标文件、终端输出、累计花费与工作模式）。其在 `anthropic.ts` 中布置了三个断点，并通过 `getEnvironmentDetails.ts` 将实时环境拼在每条用户消息末尾 [20]：

```text
[1] System Prompt                                  # [BP1] 静态系统断点
[2] Early Conversation Turns
[3] Second-to-last User Message + <env_details>    # [BP2] 滚动断点
[4] Last User Message + <env_details>              # [BP3] 滚动断点
```

把毫秒级 UTC 时间、打开标签页、累计花费和模式等易变字段塞进每轮新产生的用户消息末尾，本意是保护 `[1]` 和既有历史不被回改。但 Cline v4.1.x 接连出现的三起回归（Issue #15641、#15307、#15783）清楚暴露了这套方案的脆弱点：

- **Plan/Act 模式切换改写头部（Issue #15641）**。模式切换直接修改 `[1]` 系统提示词并隐藏 `editor` 工具，导致每次切换触发 24K 至 46K token 全量重算、卡顿 17 至 36 秒。这与 Claude Code 把模式做成固定工具形成了直接对照。
- **连续工具循环下的断点停滞（Issue #15307）**。当 Agent 连续多轮调用工具、中间没有新人类输入时，仅绑定在“最后两条用户消息”上的 `[BP2]` 与 `[BP3]` 未能随新增 `tool_result` 向前推进，导致 70K 上下文里只有前 15K 命中，后 55K 每轮全价重算。
- **独立摘要器触发压缩冷启动（Issue #15783）**。旧版压缩逻辑启用独立提示词模板从头重算摘要，在 124K token 对话上命中率为 0%，单次压缩耗时达 132 秒。

### 7. Aider：八段命名分块、仓库图锁频与保活心跳

Aider 在源码 `chat_chunks.py` 中将整份提示词切分为 8 个显式命名区块，启用 `--cache-prompts` 后按变化频率精准放置 3 个分层断点 [21]：

```text
[1] system                             # 全局固定指令
[2] examples        -> [BP1]           # 固定少样本格式示例
[3] readonly_files                     # 只读参考文件
[4] repo map        -> [BP2]           # 仓库符号图（缓存模式下锁频）
[5] done                               # 已总结的早期对话
[6] chat_files      -> [BP3]           # 当前可编辑文件全文
[7] cur                                # 当前活跃对话轮次
[8] reminder                           # 尾部输出格式提醒
```

Aider 的工程亮点在于将**缓存策略与业务参数做了显式联动** [21]：

- **自动锁定 `--map-refresh=files`**。默认情况下，Aider 的 `--map-refresh` 为 `auto`，会随每轮对话动态刷新仓库符号图。但 `repo map` 位于 `[4]`（`[BP2]`），每次重排都会击穿其后的 `done` 与体量庞大的 `chat_files`。因此开启 `--cache-prompts` 时，Aider 自动把 `--map-refresh` 锁定为 `files`，仅在显式增删聊天文件时重建仓库图，以轻微的符号图滞后换取高昂的文件上下文稳定命中。
- **保活心跳对抗 5 分钟 TTL**。开发者阅读代码、思考方案往往超过 5 分钟。Aider 提供 `--cache-keepalive-pings`，在等待人类输入的空窗期定时发送极小续期请求刷新 Anthropic 5 分钟 TTL，用微小的读取成本保住整个仓库上下文免于冷过期。

### 8. Factory：锚定结构化摘要与双阈值迟滞压缩

Factory 重点处理长程会话贴近窗口上限运行时的缓存震荡问题 [22]。其上下文保持清晰的三段式结构：

```text
[1] Static Prefix                      # 固定系统提示与工具集
[2] Anchored Structured Summary        # 增量更新的结构化锚点段
    |- Session Intent                  # 会话目标
    |- Artifact Trail                  # 已读/已改文件轨迹
    |- Breadcrumbs                     # 关键决策与未完成线索
[3] Recent Suffix                      # 近期原始对话与工具结果
```

如果上下文压缩采用单一阈值（例如达到 100K 即压缩），一旦对话触顶，接下来几乎每一两轮新增输出都会再次越线，迫使系统反复改写 `[2]` 并持续击穿 `[3]`。Factory 引入控制工程中的**双阈值迟滞（Two-Threshold Hysteresis）**：仅当上下文体积触及高水位 $T_{\max}$ 时才触发压缩，且一旦触发便一次性回落至低水位 $T_{\text{retained}}$ [22]。排空之后，系统重新获得宽达 $(T_{\max} - T_{\text{retained}})$ 的纯追加滑行区间，接下来数十轮全程维持高缓存命中。摘要区采用结构化锚点并增量合并新轨迹，避免每次从头生成散文摘要导致早期关键状态丢失。

### 9. 横向提炼：八套 Harness 背后的四组根本取舍

将这八个生产系统并置对照，可以归纳出四组贯穿所有 Agent Harness 的结构性权衡：

1. **全局池化与会话隔离的权衡**。Cursor 用薄静态头加幽灵用户消息最大化跨用户共享；Codex CLI 用线程级 `prompt_cache_key` 保护单会话高粘性，代价是同仓库短会话的跨会话启动命中率跌至约 55%。短任务密集型平台更适合薄全局头，超长单任务更依赖会话级硬粘性。
2. **动态能力扩展与静态工具前缀的权衡**。运行期直接修改请求头 `tools` 数组必然击穿全局缓存。生产验证可行的三条路线分别是：全量常驻加解码层掩码（Manus）、轻量存根加按需内联引用（Claude Code `defer_loading`），以及彻底下沉至文件系统按需发现（Cursor）。
3. **实时环境新鲜度与前缀稳定性的权衡**。毫秒时间戳、累计花费、实时标签页和自动刷新的仓库符号图一旦混入前半段，都会制造持续的缓存抖动。稳妥做法只有两种：降频锁定（Aider `--map-refresh=files`）或全面转为尾部追加消息（Claude Code `<system-reminder>`、Codex CLI `<current_time_reminder>`）。
4. **即时腾空间与成批保前缀的权衡**。Cline 旧版独立摘要器表明，脱离缓存代价只看窗口占用的压缩会带来分钟级延迟与全额重算；贴合前缀物理的压缩必须同时满足前缀复用（Cache-Safe Forking）与双阈值批量触发（Factory Hysteresis）。

## 四、裁剪悖论、静默缺陷与前沿演进

排顺上下文只是入门门槛。生产系统跑满数周后，团队通常会遇到三类更深层的问题：为什么删除历史噪声反而更贵、为什么代码毫无报错但账单翻倍，以及多智能体拓扑与底层推理研究正在如何改写边界。

### 1. 中段裁剪悖论与盈亏平衡公式

一个常见直觉是：第 20 轮发现第 5 轮某次 `cat` 输出占了 5K token，于是用中间件把它从历史里删掉或替换成短占位符，预期能省下后续每一轮的 5K token 开销。

在严格前缀匹配契约下，这笔账恰恰相反。假设删去中段的 $D$ 个 token，而其后紧跟着 $S$ 个原本已缓存的后续历史 token。删掉 $D$ 会使 $S$ 全部失配，下一轮必须按缓存写倍率 $\alpha$ 重写整个 $S$，取代原本按缓存读倍率 $\beta$ 的低价读取。这次中段编辑立刻产生的一次性超额重写成本为 $S(\alpha - \beta)$，此后每一轮省下的仅是对 $D$ 个 token 的缓存读成本 $D\beta$。忽略自然过期，收回这次破坏成本所需的最小剩余轮数 $K^*$ 为：

$$K^* = \frac{S}{D} \cdot \frac{\alpha - \beta}{\beta}$$

代入 Anthropic 的常见倍率（缓存读 $\beta = 0.1$；5 分钟缓存写 $\alpha = 1.25$，1 小时缓存写 $\alpha = 2.0$）：

- 在 50K 后续上下文之前零星删掉 5K 旧工具输出（$S = 50\text{K}, D = 5\text{K}$）：5 分钟写模式下 $\frac{\alpha - \beta}{\beta} = 11.5$，需连续再跑 $K^* = 115$ 轮才能打平；1 小时写模式下 $\frac{\alpha - \beta}{\beta} = 19$，需 $K^* = 190$ 轮才能打平。绝大多数会话远达不到这个长度，小步中段裁剪属于净亏损。
- 若改为在仅剩 20K 近期后缀之前一次性批量清理 80K 早期噪声（$S = 20\text{K}, D = 80\text{K}$），回本轮数骤降至 $K^* = 2.875$ 轮（5 分钟写）或 $4.75$ 轮（1 小时写）。

这一公式直接解释了 Anthropic 服务端工具清理提供 `clear_at_least` 批量下限参数的原因，也与 2025 至 2026 年多项学术实证完全吻合：

- ***The Complexity Trap*（NeurIPS 2025 DL4Code）** 对比了复杂的大模型摘要压缩与简单的观察遮罩，表明忽视前缀重写成本的复杂压缩机制在总花费与任务效果上常不优于简单策略 [23]。
- ***CAPC*（2026 年 7 月）** 评测了查询感知上下文压缩（query-aware compression）：由于每轮按当前问题动态重选历史片段彻底打断了前缀连续性，在 τ-bench 上反而使总成本上涨 40.1%；论文同时在 Claude Sonnet 4.6 上标定出约 3,500 token 的体量分界线，低于该阈值的单次裁剪难以覆盖前缀失配开销 [24]。
- ***Total Recall at What Cost?*（2026 年 8 月）** 指出在全量保留历史的情况下，即使享有 90% 缓存读折扣，累计成本仍随轮数按 $O(T^2)$ 增长，长程任务仍需在合适水位做批量紧缩 [25]。
- **清洗前移到入站闸口**。既然事后改中段代价极高，最直接的工程策略是在噪声写入历史前就完成截断。*TokenPilot*（EMNLP 2026 Findings）在工具结果首次进入上下文前的入站闸口执行结构化清洗，全程不触动既有前缀，在多个编码与检索基准上降低 56% 至 87% 的成本 [26]。*Break Later or Never* 则通过延后并批量化前缀截断，在维持 95% 至 98% 前缀复用率的同时将上下文体积减半、总成本降低 18% [27]。
- **引擎层 KV 裁剪原语**。清华团队的 *Cache Engineering for Agents（AKV）*（2026 年 10 月）将裁剪能力下沉至推理引擎，提供 KV 级 `drop` 与 `repos`（位置重排）原语，允许移除过期观察而免去后段重算，在软件工程基准上取得得分提升 1.7 个百分点与 27.7% 降本的双重收益 [28]。

### 2. 生产代码中的静默缓存失效

Prompt Caching 故障最棘手之处在于**彻底静默**。API 照常返回 HTTP 200，输出质量不变，只有真实账单悄悄放大 5 至 10 倍，响应延迟拉长数秒。

2026 年 10 月发表的 *Silent and Costly* 审计了开源 Agent 与 LLM 框架中的 120 个缓存修复 PR，其中 86 起属于没有任何错误抛出的静默成本浪费，22 起属于误导观测看板的遥测口径错误 [29]。高频根因高度集中在四类日常工程疏忽：

| 缺陷类型 | 占比 | 典型触发场景 | 预防手段 |
| --- | --- | --- | --- |
| **硬编码模型白名单过期** | 31% | 新增模型 ID 未加入静态 `supportsPromptCaching` 列表，SDK 静默跳过缓存标记 | 改用能力探测或配置表驱动，新增模型 CI 强制断言缓存字段已发出 |
| **遥测与计费口径错误** | 19% | 漏计 `cache_creation_input_tokens` 或把缓存读折算为 0，看板正常而账单翻倍 | 按提供商原始 usage 字段分项采集 `cache_read`、`cache_write`、`uncached_input`，定期与账单对账 |
| **多轮重拼破坏字节一致** | 13% | 字典键序漂移、消息重组、空白归一化不一致，导致请求头逐轮变化 | 对连续两轮真实出站 JSON 载荷做前缀 SHA-256 差分测试，锁死前 $N$ 块哈希 |
| **前缀混入时间戳或 UUID** | 11% | 系统提示或工具描述中嵌入 `Date.now()`、请求 UUID、跨年年份或随机 ID | 静态扫描禁止静态前缀段调用时钟与随机函数，所有时变信息移入尾部增量块 |

线上运维应当将缓存命中率纳入与测试通过率同级的回归门禁。一旦单会话第 2 轮之后的 `cache_read / (cache_read + cache_write + uncached_input)` 骤降，或在未发生压缩的普通轮次中出现 `cache_write` 逼近总输入 token，即意味着某次代码变更破坏了前缀单调性。

### 3. 多智能体编排与非前缀 KV 复用前沿

当单循环扩展到多智能体协作网络，上下文传递立即出现分叉，而底层推理系统也正在探索突破严格前缀限制的新路径。

在应用层多智能体 Harness 中，LangChain `deepagents` 团队归纳了 `isolated` 与 `fork` 两种子智能体上下文模式 [30]（社区在 `deepagents#6966` 与 `claude-code#77306` 中有持续讨论）：

- **`isolated`（隔离上下文）**。主智能体只向子智能体传递提炼后的任务说明和最小工具子集。子智能体单轮上下文短小干净、抗干扰能力强，但无法复用主会话已预热的十万级前缀，每次派发均需冷启动。
- **`fork`（前缀分叉）**。子智能体原样继承主会话的系统提示、工具列表与历史前缀，仅在末尾追加子任务指令。在共享同模型与路由粘性的条件下，子智能体首轮推理即可几乎全额命中父会话 KV 缓存，同时免去主智能体额外耗费 token 复述上下文；代价是子智能体后续每轮都要背负更大的缓存读基数，更适合短轮次、强依赖主线程上下文的调研与验证子任务。

在推理调度层，面向多智能体的缓存感知优化正在迅速推进：

- **KVFlow**（NeurIPS 2025）利用多智能体工作流图预测后续将被激活的角色节点，在显存淘汰时按距下次调用的步数排序保留与预取前缀，实现 2.19 倍吞吐提升 [31]。
- **KVCOMM**（NeurIPS 2025）针对不同角色拥有独立系统提示、却共享大段背景文本的多智能体场景，在共享段内引入锚点并在线估计偏移，即使前置系统提示分叉仍可复用超过 70% 的共享 KV，实现最高 7.8 倍 prefill 加速 [32]。
- **并发树状探索调度**。面向并行搜索与多分支验证，**CacheScout** [33]、**TOPAS** [34] 与 **TokenDance** [35] 将前缀树与请求路由、批次调度耦合，避免并行子分支相互驱逐共同祖先前缀。

更进一步，系统研究正试图放宽“严格前缀匹配”的物理约束，实现模块化、位置无关的非前缀 KV 复用：

- **Prompt Cache**（MLSys 2024）通过显式 Schema 模板为复用模块预留位置槽位，支持独立预计算块的模块化拼装 [36]。
- **CacheBlend**（EuroSys 2025 Best Paper）发现将多段独立预计算 KV 拼接时，真正受跨块交叉注意力影响严重的只有约 15% 的关键 token；仅对这 15% 执行选择性局部重算、其余 85% 直接复用，即可在保住精度的前提下大幅压缩 TTFT [37]。
- **EPIC**（ICML 2025）与 **KVLink**（NeurIPS 2025）继续消除拼接失真：EPIC 通过轻量局部重算修复拼接处的 Attention Sink 偏移 [38]；KVLink 在文档块之间引入少量可学习连接 token，在无需重算正文的情况下恢复跨文档注意力对齐 [39]。

需要保持清晰的现实边界：上述非前缀复用方案主要验证于自托管开源推理栈，截至 2026 年底，主流商用闭源 API 对外暴露的仍只有严格前缀匹配契约。因此在面向商业 API 的生产系统里，严格前缀单调性依旧是不可绕开的设计前提。

## 五、结语

从真实会话账单、推理引擎块哈希、云端厂商契约，到八套生产级 Harness 的逐段排列，一条工程分水岭已经很明确。传统 Prompt 工程习惯把上下文看成一段可以随意插拔、原地改写、随时修剪的线性文本缓冲区；在长程 Agent 中，上下文实际上是一棵**只增不减的前缀状态树**。

凡是违背前缀单调性的便利做法，无论是把动态时间塞进系统提示词、切模式时增删工具数组，还是在历史中段零星删改旧输出，最终都会以静默的十倍账单和数十秒卡顿兑现。相反，Claude Code 的三层稳定性梯度与 Cache-Safe Forking、Manus 的确定性追加日志与状态机掩码、Cursor 的幽灵用户消息与动态上下文发现、Aider 的仓图锁频，以及 Factory 的双阈值迟滞压缩，本质上都在落实同一条纪律：**把不可变性锁在头部，把易变性推向尾部，让每一次必要的破壁重写都成批发生并具备正向盈亏比**。

模型推理上限决定 Agent 能够触及多难的任务，而围绕 KV 缓存建立起来的上下文编排纪律，决定了这套能力能否以可承受的延迟和成本稳定运转。

## 参考文献

[1] Nixon, J., et al. (2026). From Requests to Sessions: Analyzing Real-World LLM Agent Workloads and Prompt Caching (FreeInference). [https://data.freeinference.org/pdf/paper/from-requests-to-sessions.pdf](https://data.freeinference.org/pdf/paper/from-requests-to-sessions.pdf)

[2] Kumar, A., & Pandey, S. (2026). TurnCost: Understanding the Economics of Multi-Turn Coding Agents under Prompt Caching. Preprint, arXiv:2610.15093. [https://arxiv.org/abs/2610.15093](https://arxiv.org/abs/2610.15093)

[3] Ji, Y. (2025). Context Engineering for AI Agents: Lessons from Building Manus. Manus Blog. [https://manus.im/blog/Context-Engineering-for-AI-Agents-Lessons-from-Building-Manus](https://manus.im/blog/Context-Engineering-for-AI-Agents-Lessons-from-Building-Manus)

[4] Lumer, E., et al. (2026). Don't Break the Cache: An Evaluation of Prompt Caching for Long-Horizon Agentic Tasks. Preprint, arXiv:2601.06007. [https://arxiv.org/abs/2601.06007](https://arxiv.org/abs/2601.06007)

[5] SGLang Team (2025). HiCache: Hierarchical KV Caching for High-Throughput LLM Serving. [https://www.sglang.io/blog/hicache](https://www.sglang.io/blog/hicache)

[6] vLLM Documentation. Automatic Prefix Caching. [https://docs.vllm.ai/en/latest/features/automatic_prefix_caching/](https://docs.vllm.ai/en/latest/features/automatic_prefix_caching/)

[7] Qin, R., et al. (2025). Mooncake: A KVCache-centric Disaggregated Architecture for LLM Serving. USENIX FAST 2025 (Best Paper). [https://kvcache-ai.github.io/Mooncake/](https://kvcache-ai.github.io/Mooncake/)

[8] NVIDIA Dynamo Documentation. KV-Aware Routing Architecture. [https://docs.nvidia.com/dynamo/knowledge-base/concepts/system-architecture/kv-aware-routing](https://docs.nvidia.com/dynamo/knowledge-base/concepts/system-architecture/kv-aware-routing)

[9] Anthropic Documentation. Prompt Caching. [https://platform.claude.com/docs/en/build-with-claude/prompt-caching](https://platform.claude.com/docs/en/build-with-claude/prompt-caching)

[10] OpenAI Developer Documentation. Prompt Caching. [https://developers.openai.com/api/docs/guides/prompt-caching](https://developers.openai.com/api/docs/guides/prompt-caching)

[11] Google AI for Developers. Gemini API Pricing and Context Caching. [https://ai.google.dev/gemini-api/docs/pricing](https://ai.google.dev/gemini-api/docs/pricing)

[12] DeepSeek API Documentation. Context Caching on Disk. [https://api-docs.deepseek.com/guides/kv_cache/](https://api-docs.deepseek.com/guides/kv_cache/)

[13] Qwen Cloud Documentation. Context Cache Developer Guide. [https://docs.qwencloud.com/developer-guides/run-and-scale/context-cache](https://docs.qwencloud.com/developer-guides/run-and-scale/context-cache)

[14] OpenRouter (2025). Prompt Caching and Sticky Routing. [https://openrouter.ai/blog/tutorials/prompt-caching-sticky-routing/](https://openrouter.ai/blog/tutorials/prompt-caching-sticky-routing/)

[15] Anthropic / Claude Code Engineering (2026). Lessons from Building Claude Code: Prompt Caching Is Everything. [https://claude.dev/blog/lessons-from-building-claude-code-prompt-caching-is-everything/](https://claude.dev/blog/lessons-from-building-claude-code-prompt-caching-is-everything/)

[16] OpenAI Engineering (2026). Unrolling the Codex Agent Loop (and `openai/codex` `prompt_caching.rs`, PR #2611, Issue #21796). [https://openai.com/index/unrolling-the-codex-agent-loop/](https://openai.com/index/unrolling-the-codex-agent-loop/)

[17] Cursor Engineering (2026). Improved Token Efficiency. [https://cursor.com/blog/improved-token-efficiency](https://cursor.com/blog/improved-token-efficiency)

[18] Cursor Engineering (2026). Dynamic Context Discovery. [https://cursor.com/blog/dynamic-context-discovery](https://cursor.com/blog/dynamic-context-discovery)

[19] OpenCode (`anomalyco/opencode`). System Prompt Ordering, Provider Caching & Pre-Compaction (PR #64542, Issue #62548, Issue #37489). [https://github.com/anomalyco/opencode](https://github.com/anomalyco/opencode)

[20] Roo Code (`RooCodeInc/Roo-Code`) & Cline (`cline/cline`). Prompt Caching Implementation (`anthropic.ts`, `getEnvironmentDetails.ts`) and v4.1.x Regression Issues (#15641, #15307, #15783). [https://github.com/RooCodeInc/Roo-Code](https://github.com/RooCodeInc/Roo-Code)

[21] Aider Documentation. Prompt Caching (`chat_chunks.py`). [https://aider.chat/docs/usage/caching.html](https://aider.chat/docs/usage/caching.html)

[22] Factory Engineering (2026). Compressing Context for Long-Horizon Coding Agents. [https://factory.com/news/compressing-context](https://factory.com/news/compressing-context)

[23] Lindenbauer, T., et al. (2025). The Complexity Trap: Simple Observation Masking Is as Efficient as LLM Summarization for Agent Context Management. NeurIPS 2025 DL4Code Workshop, arXiv:2508.21433. [https://arxiv.org/abs/2508.21433](https://arxiv.org/abs/2508.21433)

[24] Song, Y. (2026). CAPC: Cache-Aware Prompt Compression for Multi-Turn LLM Agents. Preprint, arXiv:2607.15516. [https://arxiv.org/abs/2607.15516](https://arxiv.org/abs/2607.15516)

[25] Total Recall at What Cost? Analyzing Long-Horizon Context Retention under Prefix Caching (2026). Preprint, arXiv:2608.11879. [https://arxiv.org/abs/2608.11879](https://arxiv.org/abs/2608.11879)

[26] TokenPilot: Cache-Friendly Ingestion-Gate Context Cleaning for Tool-Using Agents (2026). EMNLP 2026 Findings, arXiv:2606.17016. [https://arxiv.org/abs/2606.17016](https://arxiv.org/abs/2606.17016)

[27] Break Later or Never: Deferring Prefix Breaks in Long-Context Agents (2026). [https://synapsesocial.com/papers/6ae1904ecdb9aa523b818e55](https://synapsesocial.com/papers/6ae1904ecdb9aa523b818e55)

[28] Tsinghua University (2026). Cache Engineering for Agents: KV-Level Drop and Repositioning Primitives (AKV). Preprint, arXiv:2610.28577. [https://arxiv.org/abs/2610.28577](https://arxiv.org/abs/2610.28577)

[29] Silent and Costly: An Empirical Study of Prompt Caching Bugs in Real-World LLM Systems (2026). Preprint, arXiv:2610.34817. [https://arxiv.org/abs/2610.34817](https://arxiv.org/abs/2610.34817)

[30] LangChain Engineering (2026). Organizing Context in a Multi-Agent Harness (see also `deepagents#6966` and `claude-code#77306`). [https://www.langchain.com/blog/organizing-context-in-a-multi-agent-harness](https://www.langchain.com/blog/organizing-context-in-a-multi-agent-harness)

[31] KVFlow: Efficient Prefix Caching for Agentic Workflows (2025). Advances in Neural Information Processing Systems (NeurIPS), arXiv:2507.07400. [https://arxiv.org/abs/2507.07400](https://arxiv.org/abs/2507.07400)

[32] KVCOMM: Online Cross-Context KV-Cache Communication for Efficient LLM-Based Multi-Agent Systems (2025). Advances in Neural Information Processing Systems (NeurIPS), arXiv:2510.12872. [https://arxiv.org/abs/2510.12872](https://arxiv.org/abs/2510.12872)

[33] CacheScout: Prefix-Aware Scheduling for Parallel Agentic Exploration (2026). [https://www.alphaxiv.org/abs/2608.14624](https://www.alphaxiv.org/abs/2608.14624)

[34] TOPAS: Tree-Oriented Prefix-Aware Scheduling for Agent Serving (2026). Preprint, arXiv:2608.25523. [https://arxiv.org/abs/2608.25523](https://arxiv.org/abs/2608.25523)

[35] TokenDance: Optimizing Concurrent Prefix Reuse in Multi-Branch Agents (2026). Preprint, arXiv:2604.03143. [https://arxiv.org/abs/2604.03143](https://arxiv.org/abs/2604.03143)

[36] Gim, I., et al. (2024). Prompt Cache: Modular Attention Reuse for Low-Latency Inference. Proceedings of Machine Learning and Systems (MLSys), arXiv:2311.04934. [https://arxiv.org/abs/2311.04934](https://arxiv.org/abs/2311.04934)

[37] Yao, J., et al. (2025). CacheBlend: Fast Large Language Model Serving for RAG with Cached Knowledge Fusion. EuroSys 2025 (Best Paper), arXiv:2405.16444. [https://arxiv.org/abs/2405.16444](https://arxiv.org/abs/2405.16444)

[38] Hu, J., et al. (2025). EPIC: Efficient Position-Independent Context Caching for Serving Large Language Models. International Conference on Machine Learning (ICML), arXiv:2410.15332. [https://arxiv.org/abs/2410.15332](https://arxiv.org/abs/2410.15332)

[39] Yang, J., et al. (2025). KVLink: Accelerating Large Language Models via Efficient KV Cache Reuse. Advances in Neural Information Processing Systems (NeurIPS), arXiv:2502.16002. [https://arxiv.org/abs/2502.16002](https://arxiv.org/abs/2502.16002)
