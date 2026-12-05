---
date: 2026-12-04
category: Agent
tags: Agent, Benchmark, 用户模拟器, 评测体系
---

# 编程 Agent 基准为什么脱离现实：模糊需求、多轮纠偏与人设验收

在 SWE-bench Verified 的公开榜单上，前沿模型在 2026 年初已经推高至 80.9% [1]。单看这份成绩单，自动软件工程似乎已经接近收官。但另一组对照数字指向了完全相反的体感。METR 在 2025 年开展的随机对照试验（RCT）招募了 16 位资深开源开发者，在他们平均熟悉 5 年的成熟仓库里完成 246 项真实任务；试验前开发者预测借助 Cursor Pro 与 Claude 3.5/3.7 Sonnet 能缩短 24% 耗时，结束后仍主观觉得快了 20%，客观计时却显示使用 AI 工具反而使任务完成时间延长了 19% [2]。

高分榜单与一线体感之间的错位，根源在于传统编程 Agent 基准对现实开发做了过度理想化的裁剪。大多数经典基准默认一种“单轮闭卷发题、静态仓库冻结、单元测试一票裁决”的评测形态：需求在第一轮被完整写清，执行过程中外部代码与依赖纹丝不动，只要最终补丁跑过预设测试集便算交付成功。而在真实研发里，最初的一句话往往语焉不详，需求会在看到中间结果后分批暴露，工作区会中途发生变化，且一份跑通单元测试的补丁依然可能因为越权修改、违背交付约束或代码难以维护而被评审退回。

此文结合 2024 至 2026 年底的基准审计报告与新一代交互式评测研究，沿着静态基准失真、模糊需求与多轮纠偏、用户模拟器架构、以及单元测试之外的品味与人设验收四个层面，梳理编程 Agent 基准脱离现实的机理与补齐路径。

## 一、静态基准的两层失真

以 SWE-bench [3] 及其 500 题人工筛选子集 SWE-bench Verified [4] 为代表的第一代仓库级基准，推动了 Coding Agent 从函数补全走向真实仓库修补。但随着前沿模型持续逼近上限，这类基准暴露出两类结构性失真：评测本身是否可靠，以及评测对象是否贴合真实工作流。

### 1. 测试用例的双向偏差与数据污染

执行式测试常被视为客观无争议的裁判，但在从历史 GitHub PR 回溯构造的基准里，测试集同时存在**过宽（放行错误补丁）**与**过窄（误杀正确补丁）**两类偏差。

- **过宽测试导致假阳性**。SWE-Bench+ 对早期 SWE-Agent 搭配 GPT-4 的通过案例做了逐条人工复核，发现 32.67% 的成功补丁存在答案泄漏（原 Issue 讨论区已直接给出修法），另有 31.08% 属于依赖薄弱测试侥幸过关的可疑补丁；剔除问题样本后，真实解决率从 12.47% 骤降至 3.97% [5]。UTBoost 进一步用自动化测试生成器补强既有仓库的单元测试，在原 SWE-bench 中定位出 36 道测试不充分的题目与 345 个被误判通过的错误补丁，波及 40.9% 的 SWE-bench Lite 榜单条目和 24.4% 的 SWE-bench Verified 榜单条目，直接引发 18 次与 11 次排名变动 [6]。
- **过窄测试导致假阴性与隐藏需求**。2026 年 2 月，OpenAI 公布了针对 SWE-bench Verified 的系统性复查，并宣布停止报告该基准分数 [1]。在 138 道 o3 连续 64 次运行仍未能稳定解决的难题中，经至少 6 名工程师复核，高达 **59.4%** 存在实质性的测试或题面缺陷。其中 35.5% 属于过窄测试，硬编码了题面从未要求的实现细节（例如 `pylint-dev__pylint-4551` 的评测测试直接导入了题面未提及的新辅助函数 `get_annotation`，`django__django-14725` 要求未声明的参数名 `edit_only`）；18.8% 属于过宽范围检查，验收了超出题面描述的额外功能；其余 5.1% 存在其他结构性问题 [1]。
- **公开仓库的训练污染**。OpenAI 在同一份审计中确认，受测前沿模型已能在部分题目上复现参考补丁或逐字回忆题面细节 [1]。SWE-Bench+ 早先也统计过原数据集中超过 94% 的 Issue 创建于主流模型知识截止日期之前 [5]。

为了对抗污染与单一题型，后续涌现出按实时 PR 滚动采集的 SWE-bench-Live、引入跨语言长任务的 SWE-bench Pro，以及按真实外包赏金标价、兼顾独立实现与技术方案评审的 SWE-Lancer（1,400 余项 Upwork 任务，总标价 100 万美元）[7]。但即使把题源换成未公开仓库、把测试反复加固，只要评测形态仍停留在“一次发完完整规格、静默跑完提交补丁”，第二层失真依然存在。

### 2. 单轮闭卷假设对真实开发链路的裁剪

将静态基准与真实工程师日常使用 Coding Agent 的交互链路并排对照，被裁掉的恰恰是消耗人类大量精力的环节。

| 评测维度 | 经典静态基准（如 SWE-bench） | 真实研发交互场景 |
| --- | --- | --- |
| 需求形态 | 首轮即给齐完整问题描述与复现条件 | 起始口头描述模糊，隐含边界靠追问或看初稿后逐步暴露 |
| 环境稳态 | 仓库、依赖、工具状态与目标全程冻结 | 中途改需求、切分支、并发改代码、插队处理未完成任务 |
| 交互角色 | 用户在第一轮后彻底退场，零反馈纠偏 | 用户持续审阅 diff、提出局部返工、给出线索甚至误导 |
| 验收标准 | 隐藏单元测试通过即满分 | 功能正确只是底线，还需满足权限、解释、代码可维护性与交付偏好 |

这种裁剪直接扭曲了模型优化的方向。静态基准奖励“拿到明确题面后独自埋头暴力搜索”的能力，却几乎不考察“发现需求有歧义时该不该停下来问一句”、“中途被推翻前半段方案时能否清掉脏状态”，以及“不同技术背景的用户提同一件事时该如何调整协作方式”。

## 二、需求模糊与多轮纠偏的真实落差

当评测从单轮完整题面转向多轮模糊交互，主流大模型的分数往往出现断崖式下滑。

### 1. 从澄清到纠偏的能力断层

Laban 等人在 2025 年基于超过 20 万次模拟对话的系统实验指出，在 6 类生成任务上，将同一套完整指令拆解为多轮欠定（underspecified）对话后，所有主流闭源与开源模型平均性能下降 **39%** [8]。失分主因在于多轮不可靠性急剧放大：模型单步能力并未大幅退化，却习惯在早期轮次草率做出隐式假设并过早输出完整方案，一旦第一轮走偏，后续轮次便锚定在自身错误草稿上难以自我恢复 [8]。

进入 2026 年，四项面向真实仓库的交互式编程基准把这一落差精确量化到了代码工程层面。

| 基准名称 | 任务构造与交互设定 | 关键实测落差 | 暴露出的核心短板 |
| --- | --- | --- | --- |
| **SWE-Interact** [9] | 模拟器以模糊指令开场，私下检查仓库状态并逐条提出返工要求 | 最强模型单轮基线约 50%，切入交互后骤降至约 **25%** | 过度自主擅改（over-agentic coding）、遗忘早期要求、修复新需求时引入回归 |
| **SWE-Together** [10] | 从 11,260 条真实人机编码会话中筛选 109 个可复现任务，计入纠正轮数 | 同时衡量最终正确率与用户纠正次数（User Correction） | 仅看终态容易掩盖“靠用户反复强行纠偏才勉强修通”的协作低效 |
| **SWE-Journey** [11] | 弱到强合成长程演化任务，并从真实日志提炼 4 类用户人设驱动交互 | 11 模型均值：单轮全量提示 60.31%，软件架构师 **75.94%**，非程序员跌至 **21.82%**（13 模型均值 23.00%） | 不会准确提问、在模糊线索下定位失准且盲目自信、发现关键缺陷却无依据跳过 |
| **$\tau^2$-Bench** [12] | 双控制（Dec-POMDP）环境，Agent 与用户均调用工具共同改变共享状态 | 从无用户切换至双控制协同后，成功率显著下滑 | 跨角色状态同步与引导用户执行操作的能力明显弱于单方自主推理 |

SWE-Journey 的细粒度能力拆解尤为发人深省 [11]。在相同长程仓库任务上，面对“新手开发者”与“软件架构师”两类人设，13 个模型的平均会话长度几乎一致（25.8 轮与 25.9 轮），但最终功能测试通过率（Final F2P）却相差超过一倍（35.57% 与 78.50%）[11]。这说明拉低分数的原因不在交互轮数不够，而在于缺乏高密度技术反馈时，Agent 自身的三项交互能力全面失灵：

1. **问得不对（Asking Right）**。在面对产品经理人设时，模型平均只有 19.59% 的轮次主动征询信息，切中任务清单关键缺口的比例（`Rel%`）仅 16.67% [11]。另一方面，一味多问同样有害，过度打断会拖慢开发节奏。针对“何时该问、问什么”，CONTRA 提出通过反事实代码执行筛选澄清问题：针对候选问题的两种合理回答分别生成实现，仅当两版代码在共享输入上产生稳定行为差异时，该问题才构成真正值得向用户发起的高价值澄清 [13]。在 ClarifyCodeBench 上，这套方法使四个编程 Agent 的宏平均 F1 提升 13.88 个百分点，且在相同底模下高于 Claude Code 与 OpenHands 的原生澄清表现 [13]。
2. **找得不对且盲目自信（Finding Right）**。在 SWE-Journey 中，面对非程序员用户时，模型的错误定位率（`Miss%`）飙升至 **72.18%**（软件架构师组仅为 22.52%），沿着错误方向反而越来越自信的比例（`OC%`，包括编造依据或否决正确线索）高达 **23.14%** [11]。
3. **看见问题却敷衍跳过（Fixing Right）**。通过审计带显式思考链的模型轨迹，SWE-Journey 发现面对非程序员与产品经理时，模型在思考过程里已经注意到会影响核心需求的关键问题或歧义，却以“可能是既有问题”“先忽略”等无依据理由直接跳过的关键跳过率（`Crit%`）达到 11.43% 至 12.69%，是软件架构师组（5.37%）的两倍以上 [11]。

同时，SWE-Journey 还揭示了一个重要现象：在单轮全量提示与多轮交互之间，11 个模型的综合排名相关性为 Spearman $\rho = 0.873$，整体呈正相关，但局部名次已发生明确洗牌（例如 Qwen3.5-397B-A17B 从交互第 7 跌至单轮第 10，MiMo-V2.5-Pro 从交互第 10 升至单轮第 7，Kimi-K3 与 GLM-5.2 顺序互换）[11]。单轮强，不代表多轮协作一定排在前面。

### 2. 规格路径、环境中途变动与多任务切换

除了用户一开始说不清楚，真实开发会话还伴随三类静态基准完全测不到的动态扰动，2026 年下半年陆续出现了针对性的受控诊断集。

- **规格路径敏感性（SpecPath）**。当同一个最终需求契约经由多轮修改、撤回与补充才收敛出等价含义时，Agent 能否写出行为一致的程序？SpecPath 严格固定仓库、最终契约、验证器、Agent 系统与预算，仅改变需求演进的历史路径 [14]。在 5 项校准任务与 14 种编程 Agent 配置上，尽管汇总平均正确率看上去变化不大，但在直接给出最终规格时通过的 100 组完整样本里，有 **35 组** 在至少一条语义等价的修订历史下失败 [14]。换言之，很多 Agent 表面上遵循了“当前有效契约”，实则容易被对话历史里更显眼的旧路径带偏。
- **执行中途的环境与依赖漂移（SWE-Shift）**。真实工程里，Agent 干到一半时上游分支被合入、依赖升级、运行时状态改变或需求临时转向是常态。SWE-Shift 从同一份历史与工作区检查点出发，构造无干扰的 Clean 分支与中途插入变更的 Shifted 分支，覆盖 12 类变更、120 个场景与 9 个插入时机 [15]。实测 17 套编程 Agent 全部出现大幅下滑，其中 GPT-6 Astra 从 Clean 状态的 **67.35%** 暴跌至 Shifted 状态的 **24.79%**（配对双通过率仅 20.34%）；在涉及工具或会话状态变更与过期证据刷新的子类上，全部 17 套系统的配对成功率为 **0%** [15]。
- **同仓库未完成任务交错切换（Switch-SWE）**。现实开发者经常在同一个仓库里先修一半功能 A，中途插队处理紧急故障 B，再切回继续推进 A。Switch-SWE 在 19 个 Python 仓库里构建了 200 个焦点任务与 400 组配对会话，对比无中断直通与中间穿插其他未完成任务后的最终补丁质量 [16]。横跨 7 套主流 Coding Agent，任务切换平均带来 **11.5 个百分点** 的解决率衰减（区间 6.0 至 15.0 个百分点），主要死因是跨任务需求混淆与既有任务状态丢失 [16]。

## 三、用户模拟器的工程架构与保真边界

把多轮交互做成可复现、可扩展的自动化基准，核心部件是**用户模拟器（User Simulator）**。早期做法往往把整份题面塞进一个 LLM 提示词里，叮嘱它“扮演一位不耐烦的程序员，不要一次性说全”。这类无约束模拟器在实践中极易失控：要么聊两句就把隐藏测试细节全盘托出，要么无端编造题面里不存在的新需求，要么在 Agent 交出一段看起来头头是道的文字摘要后草率放行。

2026 年的几套代表性基准（SWE-Interact [9]、SWE-Together [10]、PersonaCodeBench [17]）不约而同收敛到一套**控制面与表达面解耦**的架构：

```text
[1] Controller (Frozen Contract & Gate)
      |--> passes active obligation, permissions, budget
      v
[2] User Simulator (Persona Dialogue Layer)
      |--> emits persona-consistent request / feedback
      v
[3] Coding Agent (Repo Edits & Tool Calls)
      |--> mutates workspace, commits diff, reports evidence
      v
[4] Online Evaluator (Diff / Test / Evidence Audit)
      |--> unmet -> targeted revision loop back to [1]/[2]
      |--> satisfied -> unlock next obligation or finish
      v
[5] Dual Final Verifiers
      |- Native Completion Verifier (unit / repo tests)
      `- Personalization Verifier   (obligations & budget)
```

这套架构靠四条约束兜住评测信度：

1. **契约预冻结与状态机门控**。在 PersonaCodeBench 中，所有附加需求的内容、披露条件、前置依赖和验收证据都在评测开始前写死；用户模拟器只能负责用符合人设的口吻表达 Controller 放行的那一条需求，无权临时加码、自行放行权限或改变评分标准 [17]。
2. **私密工作区查验而非盲信文字摘要**。SWE-Interact 的模拟器在决定是否批准交付前，会私下读取最新提交的仓库状态与 diff [9]。若 Agent 只甩出一句“已重构完成、测试通过”却未提交可核查改动，模拟器会直接打回并要求给出具体代码差异，一次只挑一个可见接口问题让 Agent 逐项返工（模拟真实同事的渐进式 Review）[9]。
3. **严格隔离隐藏测试与非目标细节**。SWE-Interact 在共享不变量提示中明确规定：凡是任务块未限定的内部辅助函数命名、文件拆分或本地实现手法，一律由 Agent 自行裁量（回复“由实现方决定”），严禁模拟器编造参数或泄露隐藏评分细则 [9]。
4. **对模拟器自身做独立可靠性审计**。模拟器本身由大模型驱动，同样会犯错。SWE-Interact 在附录的零分轨迹审计中就诚实记录了一类“模拟器遗漏需求（Missing user requirement）”导致的假阴性：在 OpenLibrary 封面链接校验一题中，隐藏验证器要求 `check_cover_url_host(cover_url)` 在缺省第二参数时使用内置白名单，但用户在整个多轮会话里从未披露单参数调用约定，导致 Agent 按双参数实现后全部报 `TypeError` 落败 [9]。PersonaCodeBench 也专门审计了在线评估器与终态验证器的证据视图错配（evidence-view mismatch）如何引发无效验证死循环 [17]。

由此可见，引入用户模拟器并不自动等于“更真实”。如果不对模拟器的信息披露完整度、抗泄漏能力和审阅一致性做独立校验，基准误差只是从“测试集噪声”转移成了“模拟器噪声”。

## 四、单元测试之外：品味决策与人设验收

即使需求在多轮对话中全部对齐、代码最终跑过了单元测试，在真实工程交付里仍横着最后一道门槛：**这份改动本身值不值得合并，以及它是否适合当前这位使用者**。

### 1. 轨迹分岔处的工程品味

在长达数十轮的开发或研究任务里，决定成败的关键往往不在某一行语法是否写对，而在中途数次架构或排障分岔口的判断，即所谓**工程品味（Taste）**：该抽象共享模块还是局部修改，先验证哪个根因假设，选哪条依赖更轻的实现路线。

Taste-Bench（2026 年 9 月）首次尝试把这种隐性判断变成可量化评测 [18]。该工作无需人工标注，直接从工程与研究 Agent 的并行尝试及单轨迹绕路记录中自动挖掘决策分岔点（decision fork）：在同一中间状态下存在多条可选方向，其中一条通向更优终态，评测对象在看不到后续结果的前提下作出选择 [18]。实测结果揭示了两个反直觉现象：

- 最强前沿模型在 Taste-Bench 上的正确率也仅为 **59.7%**；
- 对于决定性证据出现在轨迹更后方的长视界分岔点，所有模型表现均大幅下滑，且**单纯拉大推理算力预算（reasoning budget）并不能提升品味准确率** [18]。

同时，Taste-Bench 验证了品味并非不可习得：将见过终态结果的教师模型判断蒸馏给学生模型后，学生模型在未见任务上的分岔决策更准，并在 held-out 的 SWE-bench Pro 上直接拉高了端到端任务成功率 [18]。这说明“测试时多想一会儿”与“具备良好工程直觉”是两条不同的能力维度。

### 2. 从功能通过到人设联合验收

现实软件工程没有放之四海而皆准的单一验收标准。同一份能通过单元测试的补丁，交给不同处境的用户，结论可能截然相反：没有数据库建索引权限的分析师无法运行改表脚本；无法自行安装系统软件的店主需要开箱即用的交付路径；首次提交开源 PR 的新手需要把本次改动与工作区无关脏文件隔离开，并附带能复述给维护者的清晰说明；而资深并发工程师只希望看到关键竞态分析与精炼评审意见，反感冗长的入门教学。

PersonaCodeBench（2026 年 11 月）将上述差异显式形式化：把传统单轮任务 $\mathcal{T} = (I, W_0, V)$ 扩展为人设驱动任务 $\mathcal{X} = (\mathcal{T}, p)$，其中人设 $p = (s, R)$ 由静态背景档案 $s$ 与绑定到具体环境的演化义务集合 $R$ 组成 [17]。基准从 Terminal-bench 3、DeepSWE、SWE-bench-Live、SWE-Together 与 SWE-bench Pro 五个来源整合了 231 组任务人设对（公开 Lite 版含 100 对、186 条演化义务），覆盖 10 类典型场景模板及 5 个协作维度（交互偏好、专业背景、信任与质疑倾向、解释深度、验证习惯）[17]。

验收阶段采用严格的双轨验证器：原生完成验证器 $V_T(w)$ 检查代码功能正确性，个性化验证器 $\bigwedge_{r \in R} C_r(w, h)$ 检查每条必选演化义务是否在代码与交互轨迹中给出可核验证据，两者同时通过且未超预算才记为 **Joint pass** [17]。实测显示，即便是最强前沿模型，在 Lite 集上的最高 Joint pass 也仅达到 **48%** [17]。更关键的是，原生功能通过与人设满足之间出现了明确解耦：例如在设计师人设子集里，所有有效原生评测均未通过，但模型却满足了 5 项可观测人设检查中的 4 项；反过来，大量原生测试通过的补丁因违背工作区隔离、权限边界或验证报告真实性而被个性化验证器一票否决 [17]。

### 3. 现有人设基准尚未覆盖的空白

在肯定 PersonaCodeBench 推进评测边界的同时，也需看清其明确划定的设计范围，这些边界恰好标出了下一步仍未解决的核心问题：

1. **单任务单人设绑定，尚未检验跨人设排名洗牌**。为避免同一软件问题在汇总指标里重复计权，PersonaCodeBench 对每道原始任务只保留了一组固定人设绑定（`one binding per original task`）[17]。这使其能够衡量“综合人设适配率”，却无法直接回答一个更贴近模型选型的问题：当**同一批**长程任务分别交给不同验收偏好的人设（例如偏重最小侵入补丁的资深维护者、偏重完整解释与可运行交付的新手、偏重架构整洁与长期可维护性的负责人）评审时，前沿模型的相对排名是否会发生系统性反转。
2. **将人设压缩为显式预定义清单，回避了隐式偏好与权衡**。PersonaCodeBench 明确声明只有被实例化为显式任务义务的属性才参与评分，风格性描述不自动成为隐藏验收条件 [17]。这种取舍换来了极高的可复现性，但也意味着现实中大量无法提前写进检查清单的隐式判断（例如改动范围是否克制、命名与现有代码风格是否融洽、异常信息是否便于后续排查）仍停留在自动化评测视野之外。
3. **模拟器与裁判的视角一致性**。当一个基准同时拥有用户模拟器、过程评估器与终态裁判时，不同组件对“是否满足用户预期”的判定容易错位；而在真实世界里，提需求、中途打回、最终看成品验收的往往是同一个用户。如何在保证客观可核查证据（避免主观大模型裁判的偏置与讨好）的前提下，建立起贴近“同一用户既用又评”的端到端信度，仍是当前 Agent 评测设计的核心难题。

## 五、面向真实场景的评测坐标系

把过去三年从静态补丁到交互人设的评测演进拉成一条轴线，可以看出编程 Agent 基准正在沿着四个正交维度重构：

| 评测维度 | 经典单轮基准的假设 | 现实场景的真实需求 | 代表性探索工作 |
| --- | --- | --- | --- |
| **任务与环境** | 静态仓库、单题闭卷、无外部变动 | 长程演化、中途环境与需求漂移、多任务交错切换 | SWE-Shift [15]、Switch-SWE [16]、SpecPath [14] |
| **交互与澄清** | 需求一次说清，模型单向静默执行 | 模糊起手、选择性高价值澄清、多轮审阅与纠偏 | SWE-Interact [9]、SWE-Together [10]、CONTRA [13] |
| **用户差异性** | 抽象的“标准开发者”，零背景差异 | 从非程序员到架构师的跨度，权限、工具与协作风格各异 | SWE-Journey [11]、PersonaCodeBench [17]、$\tau^2$-Bench [12] |
| **验收与裁判** | 静态单元测试通过即代表全部质量 | 功能正确 + 过程证据 + 轨迹品味 + 交付契合度 | UTBoost [6]、Agent-as-a-Judge [19]、Taste-Bench [18] |

从工程落地角度看，没有任何单一数字足以代表“最强编程 Agent”。基准分数只有在同时交代四项前提时才有解释力：题面是否经过防污染与防过窄测试审计、需求是在首轮完整给出还是在多轮中受控披露、执行过程是否允许环境变动或任务切换，以及终态判定究竟只看单元测试、还是把交互成本、权限约束与交付质量一并计入。

静态单轮基准并未失去价值，它依然适合以低方差、低成本追踪模型的底层代码检索、局部推理与语法修复能力。但只要评测停留在“题目写得滴水不漏、环境一成不变、跑过单测就收工”的温室里，榜单与真实工程生产力之间的鸿沟就不会自动消失。真正贴合现实的下一代编程基准，需要把模糊需求、多轮纠偏、中途变动与差异化验收放回同一套受控实验框架里，让评测测出的不再只是做题速度，而是作为协作者在真实工程约束下可靠交付的能力。

## 参考文献

[1] OpenAI (2026). Why SWE-bench Verified no longer measures frontier coding capabilities. OpenAI Research, Feb 23, 2026. [https://openai.com/index/why-we-no-longer-evaluate-swe-bench-verified/](https://openai.com/index/why-we-no-longer-evaluate-swe-bench-verified/)

[2] Becker, J., Rush, N., Barnes, E., & Rein, D. (2025). Measuring the Impact of Early-2025 AI on Experienced Open-Source Developer Productivity. Preprint, arXiv:2507.09089. [https://arxiv.org/abs/2507.09089](https://arxiv.org/abs/2507.09089)

[3] Jimenez, C. E., Yang, J., Wettig, A., Yao, S., et al. (2024). SWE-bench: Can Language Models Resolve Real-World GitHub Issues? International Conference on Learning Representations (ICLR), arXiv:2310.06770. [https://arxiv.org/abs/2310.06770](https://arxiv.org/abs/2310.06770)

[4] OpenAI (2024). Introducing SWE-bench Verified. OpenAI Research, Aug 13, 2024. [https://openai.com/index/introducing-swe-bench-verified/](https://openai.com/index/introducing-swe-bench-verified/)

[5] Aleithan, R., Xue, H., Mohajer, M. M., Nnorom, E., et al. (2024). SWE-Bench+: Enhanced Coding Benchmark for LLMs. Preprint, arXiv:2410.06992. [https://arxiv.org/abs/2410.06992](https://arxiv.org/abs/2410.06992)

[6] Yu, B., Zhu, Y., He, P., & Kang, D. (2025). UTBoost: Rigorous Evaluation of Coding Agents on SWE-Bench. Preprint, arXiv:2506.09289. [https://arxiv.org/abs/2506.09289](https://arxiv.org/abs/2506.09289)

[7] Miserendino, S., Wang, M., Patwardhan, T., & Heidecke, J. (2025). SWE-Lancer: Can Frontier LLMs Earn 1 Million USD from Real-World Freelance Software Engineering? Preprint, arXiv:2502.12115. [https://arxiv.org/abs/2502.12115](https://arxiv.org/abs/2502.12115)

[8] Laban, P., Hayashi, H., Zhou, Y., & Neville, J. (2025). LLMs Get Lost In Multi-Turn Conversation. Preprint, arXiv:2505.06120. [https://arxiv.org/abs/2505.06120](https://arxiv.org/abs/2505.06120)

[9] Raghavendra, M., Gunjal, A., Sabharwal, A., & He, Y. (2026). SWE-INTERACT: Reimagining SWE Benchmarks as User-Driven Long-Horizon Coding Sessions. Preprint, arXiv:2606.30573. [https://arxiv.org/abs/2606.30573](https://arxiv.org/abs/2606.30573)

[10] Wu, Y., Zhao, Z., Li, S., Lee, H. H., et al. (2026). SWE-Together: Evaluating Coding Agents in Interactive User Sessions. Preprint, arXiv:2606.29957. [https://arxiv.org/abs/2606.29957](https://arxiv.org/abs/2606.29957)

[11] Deng, H., Wang, Y., Jiang, W., Yang, C., et al. (2026). SWE-Journey: Towards More Realistic Evaluation of Coding Assistants through Long-Horizon, Multi-Turn Interaction. Preprint, arXiv:2610.11559. [https://arxiv.org/abs/2610.11559](https://arxiv.org/abs/2610.11559)

[12] Barres, V., Dong, H., Ray, S., Si, X., et al. (2025). τ²-Bench: Evaluating Conversational Agents in a Dual-Control Environment. Preprint, arXiv:2506.07982. [https://arxiv.org/abs/2506.07982](https://arxiv.org/abs/2506.07982)

[13] Fang, Z., Li, Y., Zhang, Y., Jin, D., et al. (2026). CONTRA: Discovering and Qualifying Behavior-Changing Questions for Selective Clarification in LLM Code Generation. Preprint, arXiv:2610.01769. [https://arxiv.org/abs/2610.01769](https://arxiv.org/abs/2610.01769)

[14] Wu, Y., Wang, H., Yang, H., Ji, J., et al. (2026). SpecPath: Testing Coding Agents Across Contract-Equivalent Specification Histories. Preprint, arXiv:2608.09799. [https://arxiv.org/abs/2608.09799](https://arxiv.org/abs/2608.09799)

[15] Huang, V. S.-J., Li, R., Yin, Z., Mao, K., et al. (2026). SWE-Shift: Evaluating Coding Agents in Evolving Workspaces. Preprint, arXiv:2610.32196. [https://arxiv.org/abs/2610.32196](https://arxiv.org/abs/2610.32196)

[16] Chang, S., Ma, Q., Miao, Y., Liu, Q., et al. (2026). Switch-SWE: Do Coding Agents Hold Focus When Switching Between Unfinished Tasks? Preprint, arXiv:2611.02017. [https://arxiv.org/abs/2611.02017](https://arxiv.org/abs/2611.02017)

[17] Wang, H., Hou, J., Shen, H., Fan, W., et al. (2026). PersonaCodeBench: Evaluating Coding Agents in Persona-driven Human-Interactive Sessions. Preprint, arXiv:2611.05739. [https://arxiv.org/abs/2611.05739](https://arxiv.org/abs/2611.05739)

[18] Pan, W., Liu, Z., Liu, S., Zeng, J., et al. (2026). The Tasteful Agent: Measuring and Improving Taste in Long-Horizon Tasks. Preprint, arXiv:2609.25804. [https://arxiv.org/abs/2609.25804](https://arxiv.org/abs/2609.25804)

[19] Zhuge, M., Zhao, C., Ashley, D., Wang, W., et al. (2024). Agent-as-a-Judge: Evaluate Agents with Agents. Preprint, arXiv:2410.10934. [https://arxiv.org/abs/2410.10934](https://arxiv.org/abs/2410.10934)
