---
date: 2026-12-05
category: Agent
tags: Agent, Harness, Benchmark, 评测体系
---

# 同一模型换个 Harness 差 20 分：榜单里的脚手架混杂

在 Terminal-Bench 4 上，同一组模型对照出现了截然相反的胜负：把 Claude 与 GPT 放进 OpenHands 运行时，Claude 领先 7.94 个百分点；把完全相同的两个模型权重换进轻量脚手架 PI 后，Claude 反而落后 30.16 个百分点 [1]。而在 SWE-bench Verified 的 254 份公开提交记录里，同一个模型在不同脚手架之间的实测分差最高达到 29.8 个百分点，超过整个前三十名榜单总极差（8.8 个百分点）的三倍 [2]。

这类悬殊的分差暴露出一个长期被榜单排名遮蔽的结构性问题。真正上场解题的从来只是一套耦合系统 `(Model, Harness)`，其中模型权重负责条件概率预测，而 Harness（脚手架）决定系统提示词、工具集合、终端交互协议、代码编辑格式、上下文压缩、失败重试、完成前自检以及算力和时间预算。当公开排行榜把不同模型搭配不同脚手架的单一通过率排成一列时，底模能力、脚手架工程与后训练适配三股力量被混压成了一个无法拆解的数字。

此文梳理 2024 至 2026 年底关于 Coding Agent 脚手架混杂的实证审计与源码实践，先对照几组看似矛盾的方差拆解结论并界定各自成立的区间，再深入执行界面、编辑协议、闭环校验与失败指纹四类具体 Harness 机制，随后讨论后训练脚手架过拟合与自动脚手架演化的最新证据，最后给出可执行的解耦评测规约。

## 一、榜单里的脚手架混杂

在模型能力跨度拉大时，换一个更强的底模往往能轻松拉开二三十分差距；但当主流前沿模型在公开代码基准的顶部扎堆后，脚手架对排名的扰动开始与模型换代平起平坐。

### 1. 同模型跨脚手架的实测落差

多项 2025 至 2026 年的独立实测均记录到两位数级别的“纯脚手架增益”：

- **固定底模迭代脚手架跻身前五**。LangChain 团队在 Terminal-Bench 2.0（89 题）上锁定 `gpt-5.2-codex` 权重不变，仅围绕系统提示、工具和中间件做针对性调整，便将 `deepagents-cli` 的通过率从 **52.8%** 推高至 **66.5%**（净增 13.7 个百分点），排名从榜单前三十之外直接进入前五 [3]。
- **顶部榜单趋同与极差倒挂**。Liu 等人审计了 SWE-bench 四个划分共 254 份公开提交，发现 SWE-bench Verified 榜首两位均解决 500 题中的 396 题，前十名共享 285 道成功题与 51 道失败题，真正能区分它们的题目仅剩 164 道；在配对 McNemar 检验（$\alpha = 0.05$）下，前三十名里 29 对相邻排名无一能被统计显著区分，与此同时，同模型跨脚手架的观测极差却高达 **29.8 个百分点** [2]。
- **跨基准与跨任务的非单调反转**。普林斯顿 Holistic Agent Leaderboard（HAL，横跨 9 模型、9 基准共 21,730 次运行，花费约 40,000 美元）在 SWE-bench Verified Mini 上记录到同模型切换脚手架产生最高近 48 个百分点的摆动，同时观察到拉高推理思考强度（reasoning effort）在多数运行中反而压低了准确率 [4][5]。Li 等人在 TUA-Bench、ALE-CLI 与 Terminal-Bench 4 上构建了 66 组配置、6,204 条轨迹的跨矩阵评测，发现 5 个模型中有 4 个的最优脚手架随基准改变而变化，厂商自带的原生脚手架也并不稳定居首；在 Terminal-Bench 4 上，GPT 搭配轻量脚手架 PI 的得分高于重型脚手架，且单题成本不到后者的四分之一 [1]。
- **受限窗口下的机械上下文干预**。Lewis 在 169 道 SWE-bench Verified 题目上设置 20,480 token 上下文上限与 480 秒截止时间，锁定模型与任务不变，仅通过机械缩短旧工具输出并在陷入停滞或重复操作时介入提醒，就将平均单题 fail-to-pass 比例（F2PF）从 **28%** 抬升至 **49%**，完整解题数从 **43** 增至 **72**，且同一套冻结策略无需针对模型微调，直接迁移到另外三个架构各异的模型上依然同步涨分 [6]。

### 2. 两组看似矛盾的方差拆解

面对同模型动辄一二十分的波动，2026 年学界出现了三组表面上彼此冲突的定量结论。把它们的样本范围与对照口径放到同一张表里，矛盾便自行消解。

| 研究工作 | 样本与设计口径 | 实测结论 | 成立边界与条件 |
| --- | --- | --- | --- |
| **Zhang et al.**（2026 年 5 月）[5] | 3 个分数紧贴的前沿模型（GLM-5.1、GPT-5.4、Kimi K2.6）配 3 档脚手架（$H_1$ 极简开环至 $H_3$ 全闭环），100 题受控实验 | 脚手架方差 $\overline{\text{HV}} = 18.48\text{ pp}^2$，模型方差 $\overline{\text{MV}} = 2.37\text{ pp}^2$，比值 **7.80 倍**；6/9 对模型排名反转 | 模型能力已高度聚类（基线 52% 至 55%），且脚手架跨度涵盖无压缩无重试的开环基线 |
| **Bulut**（2026 年 11 月）[7] | 跨分类解释性 IRT 模型拟合 166 次 SWE-bench Verified（83,000 题次）与 143 次 Terminal-Bench 2.0（62,682 次尝试） | 在交叉连通核内，**模型占 81% 至 88% 方差**，脚手架占 8% 至 14%，交互项占 4% 至 5%；未见组合预测误差 4 至 7 个百分点 | 跨越早期至前沿多代模型（解决率 0.4% 至 79.2%），且仅比较已提交的成熟脚手架家族 |
| **Liu & Han / Vats & Golev**（2026 年 6–10 月）[8][9] | 成熟生产脚手架（Claude Code、mini-SWE-agent、OpenCode、Goose、OpenHands-SDK）配对运行与原样重跑 | 成熟脚手架间平均通过率差多在 **2 至 8 个百分点**（接近同配置重跑波动），但单题 token 开销相差 **3 至 40 倍** | 同样存在强特异交互：OpenCode 在某模型上落后 8 至 9 分，换另一模型反超 14 分 |

这三组证据勾勒出“脚手架决定论”与“模型决定论”各自的生效区间。

第一，**跨代际对比看底模，同梯队贴身肉搏看脚手架**。当样本池横跨解决率从 0.4% 到 79.2% 的多代模型时，底模能力理所当然占据 81% 至 88% 的方差 [7]。但在 2026 年真实选型和榜单前十争夺战里，候选模型本身已经挤在 3 至 5 个百分点的窄带内。在 Zhang 等人的 3×3 受控实验里，GLM-5.1、GPT-5.4 与 Kimi K2.6 在同一脚手架下的极差仅 2.5 至 5.0 分，而把脚手架从无重试开环（$H_1$）升级为带压缩、异常拦截与回滚的闭环（$H_3$），GLM-5.1 从 52.5% 跃升至 65.5%（+13.0 分），GPT-5.4 与 Kimi K2.6 各涨 8.5 分，导致 9 组跨脚手架模型两两对比中出现 6 次排名洗牌 [5]。

第二，**脚手架成熟度越过工程基线后，差异转向“特定配对契合度”与“成本效率”**。把一个缺重试、缺校验的简陋壳子换成熟脚手架，绝对通过率会暴涨；但在 Claude Code、Codex CLI、OpenCode、mini-SWE-agent 这类成熟产品之间互换时，全局平均通过率往往拉不开悬殊的统一优势，真正的分化落在“某个模型恰好适配某套工具契约”的交互项，以及相差数倍乃至 40 倍的 token 与时延账单上 [8][9]。

### 3. 公开榜单对交互项的不可识别性

要严格回答“脚手架 A 究竟是普遍更好，还是只对模型 1 有额外加成”，统计学上必须构造一个完整的 2×2 **双重差分方阵（difference-of-differences square）**：让模型 1、模型 2 分别在脚手架 A、脚手架 B 下同口径跑完，再检验交互项

$$\Delta = (A_1 - B_1) - (A_2 - B_2)$$

2026 年 12 月发表的榜单审计（Tan 等人）对 Terminal-Bench 2.0（142 条记录）和 SWE-bench Verified（180 条记录）做了系统核查，结果揭示出公开榜单严重的数据稀疏与协议错配 [10]：

- 在 SWE-bench Verified 全部 166 次有效提交中，111 个模型里有 **93 个只出现过在单一脚手架里**，模型与脚手架几乎完全共线 [7]。
- 聚焦单模型前二十名，Terminal-Bench 2.0 仅有 9/17 条目落入过任意 2×2 方阵（且最近 6 个新上榜条目中为 **0/6**），SWE-bench Verified 仅有 8/13 条目落入方阵 [10]。
- 一旦加上最基本的可比性门槛（四个单元提交时间间隔不超过 30 天、脚手架版本号一致、预算与推理档位可对齐），两个榜单前二十名中能够严格认证交互项的条目数量同时跌为 **0** [10]。例如 SWE-bench Verified 上看似凑齐方阵的对比，实际混杂了相差数月的 `mini-SWE-agent` v1.15.0 与 v2.0.0、不同月份的模型预览权重，以及 `medium` 对 `high` 的推理预算差异 [10]。即便按每题 5 次独立尝试计，Terminal-Bench 2.0 上单个 2×2 交互项的跨题可检测阈值也高达约 9.45 个百分点 [10]。

## 二、驱动分差的四类 Harness 交互机制

脚手架引起的分差与交互项都可以落到具体的工程界面上，拆解为四层机制。每一层选择都在直接改变模型看到的观测分布、动作空间与错误反馈形态。

### 1. 执行界面：有状态 PTY、定制 ACI 与程序化调用

主流 Coding Agent 在“模型如何与计算机执行环境交互”上分化出四条截然不同的路线。

| 执行模式 | 代表实现 | 核心交互机制 | 优势场景与典型短板 |
| --- | --- | --- | --- |
| **有状态统一执行（PTY）** | OpenAI Codex CLI（`exec_command` + `write_stdin`）[11] | 可按需分配伪终端（`tty: true`），通过 `yield_time_ms` 返回 `session_id`，后续按字节向运行中进程写输入或轮询输出 | 擅长交互式 REPL、调试器、长编译与后台服务，保持进程上下文不断裂；要求模型理解异步轮询与输出预算截断 |
| **薄壳命令加专用文件工具** | Claude Code、`mini-SWE-agent` [8] | 无状态或轻状态 Shell 配合独立文件读写/搜索工具，工具 Schema 精简，依赖标准 Unix 管道组合 | 上下文开销低、对强模型束缚小，跨任务迁移稳健；对缺少自律验证习惯的弱模型缺少硬兜底 |
| **定制 ACI 与重型沙箱平台** | SWE-agent [12]、OpenHands [13] | 面向模型专门设计分页文件浏览器、语法校验编辑门禁或 EventStream 事件流沙箱（终端+编辑+浏览器） | 显著降低早期与中等模型的操作失误；工具协议更重，容易在特定模型上触发轮数耗尽或额外格式摩擦 |
| **程序化工具调用（PTC）** | Anthropic `code_execution` + `allowed_callers` [14] | 模型编写一段沙箱 Python 脚本批量并发调用工具，在代码内完成循环、过滤与聚合，仅把精简终值送回上下文 | 扇出检索、日志聚合与大表处理可省 37% token 并减少十余次 API 往返；面对强依赖逐步看报错再决策的串行排障收益有限 |

Codex CLI 的 `exec_command` 与 `write_stdin` 组合在源码 `shell_spec.rs` 里体现得很清楚：`exec_command` 默认等待 `yield_time_ms = 10000 ms`（范围 250 至 30,000 ms）并设置 10,000 token 输出上限；命令若尚未结束则返回 `session_id`，模型随后可用 `write_stdin` 注入交互按键（默认 250 ms 返回）或发空写入以 5 至 300 秒窗口静默轮询长任务 [11]。相比之下，每次重新起子进程的传统无状态 Bash 工具在遇到交互式提示、调试会话或后台服务时会直接卡死或丢失状态，迫使模型多走数轮补救命令。

Anthropic 在 2025 年 11 月推出的程序化工具调用（Programmatic Tool Calling, PTC）则从另一个方向改写执行回路 [14]。传统自然语言工具调用下，分析一份大日志或跨 20 位成员汇总报销记录需要 20 余次完整推理往返，原始中间数据全部涌入上下文窗口；开启 PTC 后，模型生成一段异步 Python 脚本在沙箱内并发调用工具并自行筛选汇总，上下文输入从 200 KB 原始数据压缩到约 1 KB 结果。Anthropic 公开评测显示，PTC 在复杂研究任务上将平均 token 消耗从 43,588 降至 27,297（降低 **37%**），内部知识检索准确率从 **25.6%** 升至 **28.5%**，GIA 基准从 **46.5%** 升至 **51.2%** [14]。但 PTC 同样存在清晰边界：当排障路径高度不确定、每一步必须由模型亲自审阅歧义报错来决定下一步假设时，强行把试探过程打包成脚本反而会丧失逐轮纠偏的灵活性。

### 2. 代码编辑协议：补丁格式与结构化定位

很多看似“模型写错代码”的失败，拆开轨迹后实为**代码编辑格式无法落地**的脚手架故障。

2026 年 2 月，Can Bölük 在 16 个模型（每模型 3 次独立运行、共 180 项编辑任务）上仅替换编辑工具，将传统的 `patch`（统一差异补丁）和 `search/replace` 改为基于内容短哈希行锚点的 `hashline` 协议（读文件时每行附带 `行号:两位哈希`，修改时按锚点引用而无需原文复述上下文）[15]。实验显示，`hashline` 在 16 个模型上相对 `patch` 平均提升 **+15 个百分点**，在 14/16 个模型上胜出：Grok Code Fast 1 从 6.7% 跃升至 68.3%（+64.6 分），MiniMax M2.1 提升 +41.7 分，GPT-5.1 Codex Mini 在 v2 版下从 60.0% 升至 77.5%，Grok 4 Fast 的输出 token 减少 61%；不过 DeepSeek V3.2 反而下滑 5.0 分，说明不同模型对编辑协议的适配方向并不一致 [15]。

2026 年 4 月，Geometric 团队用 29 项覆盖 100 行至 4,200 行文件的 Python 编辑任务，把 7 种编辑格式（AST 节点编辑、整文件重写、Search/Replace、Unified Diff 与三种 Hashline 变体）放进同一基准并拆出“格式失败（补丁根本打不上）”与“逻辑失败（打上了但逻辑错）” [16]。结果极具代表性：

- **强弱模型对编辑格式的敏感度天差地别**。`o4-mini` 在 AST 编辑下取得 **100.0%**，切到 Unified Diff 时暴跌至 **20.7%**；`Haiku 4.5` 在整文件重写下达 **96.6%**，切到 Hashline Unified Diff 跌至 **37.9%**；而 `Opus 4.6` 与 `GPT-5.4` 在多种格式间维持在 86.2% 至 100.0% 的高位 [16]。
- **格式失败占主导**。在全部 40 起 Unified Diff 失败里，有 **31 起** 是补丁上下文差一个空格或缩进导致 `Could not find matching context` 直接拒收的纯粹格式故障，真正的逻辑错误仅 9 起；换成 AST 编辑后，格式失败归零（0 起格式失败，仅 4 起逻辑失败）[16]。

这也解释了为何不同厂商各执一词：Codex CLI 采用 V4A 差异补丁格式（`apply_patch`），在经过专门后训练的 Codex 系列模型上表现稳健，但把同一套 `apply_patch` 工具直接套在未经对应训练的外部模型上，格式拒收率便会立刻拉低榜单成绩。

### 3. 闭环校验、死循环拦截与上下文压缩

把时间拉长到数十轮仓库任务后，决定成败的往往转向脚手架的控制回路设计。

LangChain 团队公开拆解了 `gpt-5.2-codex` 在 Terminal-Bench 2.0 上从 52.8% 跃升至 66.5% 的四项具体中间件改动 [3]：

1. **启动期环境预探测（`LocalContextMiddleware`）**。任务开始时自动扫描当前目录树与 Python 等工具链路径并注入初始上下文，减少模型在探索阶段因找错路径引发的级联失误。
2. **退出前强制自检门禁（`PreCompletionChecklistMiddleware`）**。轨迹分析发现，最高频的失败模式是模型改完代码、扫一眼自己的 diff 觉得合理便直接收工；该中间件拦截模型的首次退出意图，强制对照原始任务规格再跑一轮针对边界条件的实测验证。
3. **单文件死循环检测（`LoopDetectionMiddleware`）**。统计对同一文件的连续编辑次数，超过阈值后注入“跳出当前思路重新审视方案”的提醒，打断长达十余轮的小修小补死循环。
4. **时间预算倒计时提示**。大模型对墙钟耗时缺乏直觉，接近超时前主动提醒收敛并进入测试验证。

在信息组织层面，确定性静态锚点与及时裁剪同样能直接转化为分数。Lin 等人在 Codex 上注入轻量级函数调用与继承关系注释（Deterministic Anchoring），在仅增加约 10% 输入 token 的前提下，将函数定位 `Func@5` 提高 2.2 个百分点、平均交互缩短 1.6 轮、跨次运行方差大约减半，单次 `Pass@1` 提高 **3.4 个百分点** [17]。而在 `arXiv:2605.23950` 的控制论建模里，将 Harness 视作闭环控制器 $\mathcal{C}_H$、将 LLM 视作随机策略 $\pi_\theta$，其核心职责正是压缩状态漂移、缩短反馈滞后并在异常重复时实施回滚 [5]。

### 4. 成本、轮数与算力预算的隐性分化

即便两套脚手架跑出相近的通过率，背后的资源消耗与失败模式也可能完全不同。Vats 与 Golev 在 Terminal-Bench Pro 的 50 题分层子集上对比 Goose、OpenCode 与 OpenHands-SDK 时发现，同模型跨脚手架的通过率差距为 0 至 8 个百分点，但**每解决一道题消耗的 token 差距高达 40 倍** [9]。更关键的是，失败指纹几乎由脚手架决定而非由模型决定：Goose 集中死于推理偏航（`REASON`），OpenHands-SDK 集中死于校验与步数上限（`VERIFY/MAX_TURNS`），OpenCode 集中死于空转等待与超时（`idle-loop/TIME`） [9]。

Li 等人的配对轨迹分析进一步补全了机制解释：在绝大多数任务里，修复动作本身都由模型主动发起，脚手架的决定性作用在于**能否把失败信息整理成该模型能消化的形态回传** [1]。例如 GPT 在轻量无冗余的 PI 脚手架下效率最高；而较容易输出畸形工具调用的 Kimi，在具备结构化报错修复能力的 `openJiuwen` 脚手架下横跨三个基准稳定拿下最高分（领先 5.61 至 11.11 个百分点） [1]。

## 三、后训练脚手架过拟合与协同演化

进入 2026 年后，模型与脚手架的边界变得更加模糊：前沿实验室不再只是先训好一个通用对话模型再套壳，而是直接在自有生产 Harness 的容器环境里采集轨迹、执行监督微调（SFT）与可验证奖励强化学习（RLVR）。这直接引出一个尖锐问题：训练出来的究竟是通用的软件工程能力，还是对特定脚手架的过拟合？

### 1. 轨迹分布绑定与外来脚手架失效

Chen 等人（2026 年 10 月）在 **CoTrace** 中对“脚手架与模型协同演化”做了系统消融 [18]。过去常见做法是在脚手架搜索阶段把所有候选脚手架跑出来的成功轨迹混进同一个回放池训练模型；CoTrace 的对照实验表明，一条轨迹对训练的价值强依赖生成它的运行时脚手架。使用与目标运行时严格匹配的紧凑语料做 SFT，比把多个兄弟脚手架的更大规模轨迹混在一起训练，以显著更低算力带来更稳定的提升（在 Tmax 划分上将 Qwen3.5-9B 从 78 题推至 88 题，在线 RL 进一步推至 90 题）[18]。

更关键的结论出现在分布外（OOD）泛化测试里：在 Terminal-Bench 2.1 与 SWE-bench Lite 上，**迁移成败从根本上取决于训练运行时与评测运行时的脚手架兼容性**；一旦把训练好的权重放进格式、工具契约或错误恢复流程不一致的“外来脚手架（foreign scaffold）”，模型就会反复触发程序性执行崩溃（procedural execution breakdown）[18]。换言之，榜单上某模型在自家原生脚手架里表现抢眼，换到第三方统一评测壳里却骤降一二十分，很可能源于训练期的工具文法与反馈节奏绑定，而未必代表底模推理能力本身落后。

### 2. 多脚手架强化学习的迁移边界

既然单脚手架训练容易绑定，在多个脚手架上联合做强化学习能否消除依赖？2026 年秋天的两篇研究从正反两面划出了清晰边界：

- **小模型与受限多脚手架 RL 难以盖过脚手架本身差异**。Le 等人（2026 年 9 月）从同一个 Qwen3-8B SFT 权重出发，在 Aider、OpenHands、Qwen Code 与 SWE-agent 四个脚手架的冻结轨迹上分别采用组内（Within）与跨脚手架（Cross）奖励归一化执行 GRPO 训练，并在 SWE-bench Verified 上同时评测四个源脚手架和一个**未见脚手架** [19]。结果非常冷静：两种归一化规则在训练脚手架上仅带来 +0.48 与 +0.77 个百分点的平均增益，在未见脚手架上均未显著超过 SFT 基线；而在所有模型变体取平均后，四个评测脚手架最高与最低的解决率本身就相差 **7.13 个百分点**，几乎是 RL 训练增益的十倍 [19]。
- **大规模高质量任务 RL 可以在高能力基座上实现跨脚手架泛化**。Mehta 等人（2026 年 10 月）对 Kimi K2.7 Code（1T 总参、32B 激活的 MoE 模型）在 1,700 道专家构造的仓库与终端任务上执行纯 RL（GSPO，rank-32 LoRA，奖励设定为目标检查通过率且任何既有回归测试失败即归零）[20]。仅训练一个 epoch，模型在全部六个外部基准上同步涨分，包括 SWE-bench Pro（60.1 至 64.8）、DeepSWE（31.0 至 43.4）、Terminal-Bench 2.1（67.4 至 82.0）、Terminal-Bench 3（1.4 至 12.1）与 SWE-Marathon（5.0 至 25.0），中位轨迹步数缩短 24% 至 35%，且在**两种训练期从未见过的脚手架上同样获得显著提升** [20]。配对轨迹分析说明，这类可迁移增益源于通用工程习惯的习得，具体表现为不再漏掉边缘需求、不再只测自己能过的用例、不再破坏既有测试，也不再跳过未验证假设 [20]。

两项研究对照看，结论十分清楚：**工具语法与交互节奏层面的适应很容易锁死在训练脚手架里，而严谨的排障、回归保护与端到端验证习惯具备跨脚手架迁移能力**。凡是没有报告“未见脚手架（unseen harness）”成绩的 Agent RL 论文，都无法区分自己练出来的是通用工程能力还是特定壳子的熟练度。

### 3. 脚手架作为自动优化对象

另一个加速榜单混杂的趋势是：脚手架本身正从人工编写的固定代码，变成可以针对基准自动搜索演化的可训练组件。

Lee 等人在 **Meta-Harness**（2026 年 3 月）中构建了外层代理搜索框架，让提案 Agent 通过文件系统直接读取所有历史候选脚手架的源码、得分与完整执行轨迹，并迭代重写脚手架代码 [21]。这套自动搜索产出的脚手架在 TerminalBench-2 上超过了人工精心调优的基线，在检索增强数学推理上发现的单一脚手架迁移到 5 个未见模型后仍平均提升 4.7 个百分点 [21]。Xu（2026 年 9 月）进一步让同一冻结模型同时充当解题者与脚手架优化者，从 49 行种子脚手架出发跨 5 个基准联合演化：GLM-5.3 与 GPT-5.6 Sol 在分布内提升约 5 分并追平 Claude Code 与 Codex（GPT-5.6 Sol 演化出的脚手架在 5 个分布外基准上同样追平 Codex），而较弱的同系模型受益极小（GLM-5.3-Flash 不足 2 分，GPT-5.6 Luna 甚至低于种子基线）[22]。

这意味着评测里又多了一层暗度陈仓的风险：如果某个榜单提交的脚手架本身已经在相似题目分布上做过自动化搜索或针对性中间件调优，它与底模权重绑在一起报出的高分，就更不能直接外推为模型在普通开发者环境里的真实水平。

## 四、解耦模型与脚手架的评测规约

既然 `(Model, Harness)` 的耦合无法在物理上抹除，工程与学术评测能做的是把混杂显式拆开，不再用一张单列排行榜回答三个完全不同的问题。

```text
Question 1: Which base model is stronger?
  -> Freeze one open reference harness H_ref (same budget/effort)
     Compare (M_1, H_ref) vs (M_2, H_ref)

Question 2: Is a harness gain general or model-specific?
  -> Run a complete 2x2 factorial square under unified protocol:

                  Harness A      Harness B
     Model 1  [     A_1            B_1     ]  -> Harness effect on M_1
     Model 2  [     A_2            B_2     ]  -> Harness effect on M_2
                    |              |
     Interaction: Delta = (A_1 - B_1) - (A_2 - B_2)  (with paired SE)

Question 3: Which end-to-end product ships best per dollar?
  -> Compare native (M_1, H_1) vs (M_2, H_2) under equal USD/time caps
```

综合 2026 年各项审计建议（`Harness Card` [5]、2×2 方阵协议 [10]、重跑噪声基线 [8] 与连通核 IRT 拆解 [7]），一份经得起推敲的 Coding Agent 评测至少需要守住四条操作线：

1. **随成绩附带结构化 Harness Card**。按 Zhang 等人提出的 ETCSOVG 七层框架公开脚手架元数据：执行沙箱与步数/时间预算（Execution）、工具清单与编辑协议（Tool）、窗口与压缩策略（Context）、推理档位与路由（Orchestration/System）、校验与异常回滚钩子（Verification/Guardrails）[5]。不披露脚手架版本与预算的裸分，不具备横向可比性。
2. **把“底模评测”与“整机评测”彻底分表**。比较底模时，必须把候选模型放进同一个冻结的开源参考脚手架（例如 `mini-SWE-agent` 或 `Terminus 2`），同时注意对照原生脚手架以防误伤深度协同优化的模型；比较完整产品时，允许厂商使用各自原生脚手架，但必须严格对齐单题美元上限、最大时长、容器算力与禁止人工干预边界。
3. **把重跑方差与配对误差棒摆在分数旁边**。面对 500 题或 89 题规模的基准，必须报告同配置原样重跑的方差以及跨题配对标准误（如 McNemar 检验或配对 Bootstrap 置信区间）[2][8][10]。单次运行领先 2 至 3 个百分点而没有重跑与配对检验支撑时，不能写成确定的排名超越。
4. **把跨脚手架迁移和单位成本列为必测指标**。凡是宣称通过后训练或 RL 提升了 Agent 通用编码能力的工作，必须至少在一个训练期未见过的脚手架上给出对照分数 [19][20]；所有评测除通过率外，须同步披露每道已解决题目的中位 token、真实缓存后花费、平均墙钟时间与失败类型分布 [9]。

## 五、结语

同一模型换一个脚手架差出十几甚至二三十分，说明 Coding Agent 榜单上的“名次”从来不是纯模型能力的单调映射。在前沿模型彼此紧贴的区间里，有状态终端还是无状态脚本、补丁格式还是行锚点/AST 编辑、有没有退出前强校验和死循环拦截、训练轨迹与评测壳是否同源，都足以改写胜负，甚至制造出 3 倍到 40 倍的成本落差。

把榜单里的脚手架混杂拆清，目的在于校准归因口径。只有把底模权重、脚手架机制与二者的交互项放进受控的交叉实验里分别计量，团队才能准确判断下一次投入应当流向更强的底模训练、更稳健的编辑与校验回路，还是解除不合理的训练期脚手架耦合。

## 参考文献

[1] Li, Y., Zhou, Y., Teng, Y. L., Yang, F., Deng, Y., et al. (2026). Finding the Right Fit: Model-Harness Interactions across Agent Tasks. Preprint, arXiv:2610.00917. [https://arxiv.org/abs/2610.00917](https://arxiv.org/abs/2610.00917)

[2] Liu, F., Liu, Y., Sun, R., Luo, L., & Guo, S. (2026). Coding Agents Have Converged: Why the SWE-bench Leaderboard Can No Longer Order Its Top Entries, and What to Measure Instead. ADMA 2026, arXiv:2609.17394. [https://arxiv.org/abs/2609.17394](https://arxiv.org/abs/2609.17394)

[3] LangChain Engineering (2026). Improving Deep Agents with Harness Engineering. LangChain Blog, Feb 2026. [https://www.langchain.com/blog/improving-deep-agents-with-harness-engineering](https://www.langchain.com/blog/improving-deep-agents-with-harness-engineering)

[4] Kapoor, S., Stroebl, B., Kirgis, P., Nadgir, N., Siegel, Z. S., et al. (2025). Holistic Agent Leaderboard: The Missing Infrastructure for AI Agent Evaluation. Preprint, arXiv:2510.11977. [https://arxiv.org/abs/2510.11977](https://arxiv.org/abs/2510.11977)

[5] Zhang, Y., Wang, J., Ge, Y., Xu, W., Hamm, J., & Reddy, C. K. (2026). Stop Comparing LLM Agents Without Disclosing the Harness. Preprint, arXiv:2605.23950. [https://arxiv.org/abs/2605.23950](https://arxiv.org/abs/2605.23950)

[6] Lewis, S. (2026). Same Model, Different Harness: Different Coding-Agent Results. Preprint, arXiv:2608.26218. [https://arxiv.org/abs/2608.26218](https://arxiv.org/abs/2608.26218)

[7] Bulut, O. (2026). Model or Scaffold? Decomposing the Ability of AI Coding Agents with Explanatory Item Response Theory. Preprint, arXiv:2611.41619. [https://arxiv.org/abs/2611.41619](https://arxiv.org/abs/2611.41619)

[8] Liu, Y., & Han, Z. (2026). What Does a Harness Buy? Tokens, Mostly. Preprint, arXiv:2610.04433. [https://arxiv.org/abs/2610.04433](https://arxiv.org/abs/2610.04433)

[9] Vats, N., & Golev, O. (2026). The Scaffold Effect in Coding Agents: Harness Choice as a Hidden Variable in Coding-Agent Evaluation. Preprint, arXiv:2607.22585. [https://arxiv.org/abs/2607.22585](https://arxiv.org/abs/2607.22585)

[10] Tan, Y., Jia, Y., Zhu, Y., Han, W., Wang, S., et al. (2026). Can Coding-Agent Leaderboards Tell Whether a Harness Advantage Is Model-Specific? An Audit of Terminal-Bench and SWE-bench. Preprint, arXiv:2612.00693. [https://arxiv.org/abs/2612.00693](https://arxiv.org/abs/2612.00693)

[11] OpenAI (`openai/codex`). Unified Exec Shell Tool Specification (`codex-rs/core/src/tools/handlers/shell_spec.rs`). [https://github.com/openai/codex/blob/main/codex-rs/core/src/tools/handlers/shell_spec.rs](https://github.com/openai/codex/blob/main/codex-rs/core/src/tools/handlers/shell_spec.rs)

[12] Yang, J., Jimenez, C. E., Wettig, A., Lieret, K., Yao, S., et al. (2024). SWE-agent: Agent-Computer Interfaces Enable Automated Software Engineering. Preprint, arXiv:2405.15793. [https://arxiv.org/abs/2405.15793](https://arxiv.org/abs/2405.15793)

[13] Wang, X., Li, B., Song, Y., Xu, F. F., Tang, X., et al. (2024). OpenHands: An Open Platform for AI Software Developers as Generalist Agents. Preprint, arXiv:2407.16741. [https://arxiv.org/abs/2407.16741](https://arxiv.org/abs/2407.16741)

[14] Anthropic Engineering (2025). Introducing Advanced Tool Use (Tool Search Tool, Programmatic Tool Calling, and Tool Use Examples). Anthropic Research, Nov 24, 2025. [https://www.anthropic.com/research/advanced-tool-use](https://www.anthropic.com/research/advanced-tool-use)

[15] Bölük, C. (2026). We improved 15 LLMs at coding in one afternoon. Only the harness changed (The Harness Problem / Hashline). Feb 12, 2026. [https://stencil.so/blog/the-harness-problem](https://stencil.so/blog/the-harness-problem)

[16] Foxabbott, J. (2026). AST Edits: The Code Editing Format Nobody Uses. Geometric Research, Apr 2, 2026. [https://geometricagi.github.io/2026/04/02/ast-edits.html](https://geometricagi.github.io/2026/04/02/ast-edits.html)

[17] Lin, Z., Zhou, M., Yang, Y., & Li, L. (2026). How Much Static Structure Do Code Agents Need? A Study of Deterministic Anchoring. Preprint, arXiv:2606.26979. [https://arxiv.org/abs/2606.26979](https://arxiv.org/abs/2606.26979)

[18] Chen, J., Zhang, J., Ye, Q., Pruksachatkun, Y., Zhang, H., et al. (2026). CoTrace: Data Recipes for Training Terminal Agents with Harness-Model Co-Evolution. Preprint, arXiv:2610.10426. [https://arxiv.org/abs/2610.10426](https://arxiv.org/abs/2610.10426)

[19] Le, C., Cheng, J., He, Q., Li, R., Li, Y., et al. (2026). Multi-Harness Reinforcement Learning for Coding Agents: Training Gains and Harness Dependence. Preprint, arXiv:2609.04518. [https://arxiv.org/abs/2609.04518](https://arxiv.org/abs/2609.04518)

[20] Mehta, S., Ritchie, L., & Chen, E. (2026). Cross-Benchmark Transfer from RL on Agentic Coding Tasks. Preprint, arXiv:2610.00890. [https://arxiv.org/abs/2610.00890](https://arxiv.org/abs/2610.00890)

[21] Lee, Y., Nair, R., Zhang, Q., Lee, K., Khattab, O., et al. (2026). Meta-Harness: End-to-End Optimization of Model Harnesses. Preprint, arXiv:2603.28052. [https://arxiv.org/abs/2603.28052](https://arxiv.org/abs/2603.28052)

[22] Xu, Q. (2026). Multi-Task Self-Evolving Harnesses with the Agent as Its Own Optimizer. Preprint, arXiv:2609.38372. [https://arxiv.org/abs/2609.38372](https://arxiv.org/abs/2609.38372)
