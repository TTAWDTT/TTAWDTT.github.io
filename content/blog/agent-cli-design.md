---
date: 2026-12-03
category: Agent
tags: Agent, CLI, 工具设计, 工程实践
---

# 面向 Agent 的 CLI 设计：从输入输出契约到安全边界

假如一个命令行工具在人类工程师手里十分顺手：支持 `tomorrow` 这类模糊日期，删除前弹出 `[y/N]` 确认，查询结果以彩色对齐表格打印，还提供几个一键汇总多套系统的快捷命令。把同一个工具直接交给 Coding Agent，结果往往并不理想。子进程会在 `[y/N]` 处挂起直至超时，彩色 ANSI 转义码和表格边框会挤占上下文窗口，跨源聚合里的局部失败会被静默折算为空结果，快捷命令里的语法重写也会在无提示的情况下改掉查询语义。

问题出在优化目标的冲突上。面向人类的 CLI（Human DX）优化的是记忆负担、击键次数、视觉可读性与容错交互；面向 Agent 的 CLI（Agent DX）优化的是确定性、零歧义、上下文效率、错误可恢复性与安全边界。

近两年关于“应该用 CLI 还是 MCP”的争论很多，但这个二选一本身容易掩盖真正的问题。Mario Zechner 在同一套终端能力上做过 120 轮对照测试，接口设计合理的单个 MCP 与 CLI 成功率同为 100%，总花费几乎一致（19.45 美元对比 19.95 美元）[1]。影响可靠性的核心变量是接口契约与粒度边界，而不是底层传输协议。

此文梳理面向 Agent 的 CLI 设计中的六个关键环节，结合 Google Workspace CLI（`gws`）、Algolia CLI、GitHub CLI（`gh`）、飞书 `lark-cli` 与 `tongji-cli` 的工程实践，以及 2026 年关于工具粒度的实证研究，讨论这套接口边界应当如何划定。

## 一、CLI 为什么在 Agent 时代重新回到中心

在多种专用工具协议并存的情况下，CLI 依然是许多长程 Coding Agent 的主力执行界面，原因集中在四个工程特性上。

第一是渐进式发现带来的上下文节省。典型 MCP 服务通常在会话初始化时将全部工具 Schema 注入上下文。Mario Zechner 的实测显示，Playwright MCP 的工具定义占用约 13.7K token，Chrome DevTools MCP 占用约 18K token，而等价 CLI 的说明文档仅需约 225 token [1]。Cloudflare 在 Code Mode 的对比中给出过更大规模的案例，某个大型 API 全量暴露 Schema 需要约 117 万 token，改为按需发现与代码调用后降至约 1000 token [1]。CLI 的子命令树天然支持按需读取，未触及的命令不消耗上下文预算。

第二是低成本的可组合性。输出可直接通过管道接入 `jq` 裁剪字段、接入 `rg` 筛选模式，或落盘为中间文件供后续步骤验证，无需为每一种后处理需求在服务端增加专用接口。

第三是模型在预训练阶段的强先验。大语言模型在代码仓库、Shell 脚本和 Unix 工具链上见过大量真实调用样本，对子命令结构、标准流和退出码的理解深度远高于新造的专有调用格式。

第四是可复现性。单条命令本身就是完整且可独立重放的调用记录，人类与 Agent 共享同一套排障界面。

CLI 的短板同样明显。它不适合承载长连接流式状态和图形化交互向导，原生缺少强类型参数校验，也缺少统一的高风险写入拦截机制。后文五个部分讨论的，是如何在 CLI 设计层面逐一补齐这些缺口。

## 二、可发现性与运行时自省

人类使用 CLI 可以依靠长期记忆与网页文档，Agent 每次进入新会话则必须重新获取接口形态。参数名猜错一次，代价是一轮无效推理、一次失败调用，以及混入后续上下文的噪声报错。

将 CLI 本身做成机器可读的运行时文档，是目前最直接的改进路径。Justin Poehnelt 在重写 Google Workspace CLI（`gws`）时，把运行时 Schema 自省作为核心设计原则 [2]。2026 年 5 月，Algolia 工程团队在重写 Algolia CLI（v1.8.1）时沿用了同一思路，引入了 `algolia describe` 与 `algolia schema` [3]。调用方不再需要从排版各异的自然语言 `--help` 中抽取语法，而是直接读取带版本号的 JSON 签名，获取合法字段、必填约束、响应结构以及所需的权限 scope。

```bash
# 运行时自省：先查结构，再调业务命令
gws schema drive.files.list
algolia describe objects browse
```

运行时自省解决的是“单个命令如何合法调用”，解决不了“面对跨步骤需求时应按什么顺序组合命令”。目前较为通行的补足方式，是在二进制之外维护一层按需加载的 Skill 文档。`gws` 随仓库分发了超过 100 份 `SKILL.md`，飞书 `lark-cli` 将各业务域拆分为独立 Skill 并按触发条件加载对应参考文档，`tongji-cli` 同样将多步校园业务编排从代码抽离至 `SKILL.md`。

在帮助信息与 Skill 文档中放入具体示例具有很高的收益。Anthropic 在工具使用研究中测得，在说明中补充 1 到 5 条真实参数示例，可将复杂参数场景的调用准确率从 72% 提升至 90% [1][4]。抽象的规则说明难以替代可直接对照的合法调用样例。

## 三、输入契约与非交互防呆

Agent 通常在非交互子进程中执行命令，缺少人工观察与即时纠错能力。输入层的核心约束是消除隐式交互假设与模糊解析。

### 1. 非 TTY 下绝不挂起

《Command Line Interface Guidelines》（`clig.dev`）早已指出，命令行工具应当检测 `stdin` 与 `stdout` 是否连接至交互终端 [5]。在 Agent 调用场景下，这条规范需要作为硬性边界执行。当 `stdin` 非 TTY 时，命令不得进入交互式确认、密码提示、多选菜单或分页器（pager），缺少必填参数或确认标记时应当立即返回非零退出码，并指明缺失的选项名称。

判断非交互模式应当依据终端状态本身或显式传入的 `--no-input` 选项，而不应通过检测特定环境变量自动跳过危险操作的确认流程。依赖环境变量放行门禁会直接削弱安全隔离。

### 2. 结构化载荷优先于零散旗标

传统 CLI 常为嵌套字段设计大量缩写选项，这对人工输入很方便，但容易在 Agent 拼接复杂参数时引入歧义与 Shell 引号转义错误。`gws` 的做法是直接提供 `--params` 与 `--json` 接收原始结构化载荷，并支持从 `stdin` 或文件读入，减少 CLI 层的有损翻译 [2]。

时间参数遵循同样的逻辑。`tomorrow`、`next week` 在时区、自然周起点与教学周口径上均存在歧义。`lark-cli calendar +agenda` 明确只接收 ISO 8601 字符串（如 `2026-12-03T00:00:00+08:00`）和 Unix 时间戳，拒绝自然语言日期。将日期换算留在模型侧显式计算，CLI 只接收无歧义的绝对时间，能够减少隐蔽的时间窗口错位。

### 3. 针对模型畸形输入的边界校验

人工输入极少在参数中夹带不可见控制字符或在资源 ID 中拼入查询串，但长上下文中的模型输出常出现这类边界错误。Algolia CLI 在重写时专门增加了对 `\r`、`\n` 及空字节等控制字符的拦截 [3]；`gws` 在请求发出前拒绝内嵌 `?`、`#` 及双重 URL 编码的路径参数 [2]；`lark-cli` 则限制 `--file` 与 `--output` 仅接受当前工作目录下的相对路径，拒绝越界绝对路径以防路径穿越。这些防线应当内建在参数解析阶段，而不应假设调用方总是守规矩的。

## 四、输出契约、上下文约束与失败语义

输入层决定命令能否准确触发，输出层则直接影响上下文消耗与后续推理是否产生误判。

### 1. 流分离与纯净机器格式

`stdout` 与 `stderr` 必须严格分工。`stdout` 只输出机器可解析的结构化数据（默认 JSON / NDJSON，或通过 `--json` 显式开启），`stderr` 承载日志、下载进度、版本升级通知与诊断信息。当 `stdout` 非 TTY 时，应自动关闭 ANSI 色彩转义码、动画进度条与字符画边框。混入 `stdout` 的一行版本更新提示足以破坏 `jq` 或 JSON 解析器，迫使 Agent 多花数轮处理格式异常。

### 2. 控制上下文膨胀的三种机制

真实业务 API 的响应体常包含数十至上百个冗余元数据字段，单次全量查询即可向终端倾倒数万 token。在长程任务中，一次无约束的输出足以提前触发上下文压缩，导致早期关键约束丢失。输出层通常需要三类裁剪机制。

- **字段投影（Field Masks）**。通过 `--fields` 允许调用方只取所需字段，在服务端或 CLI 出口处剔除无关负载（如 `gws` 的字段掩码支持 [2]）。
- **受控默认分页与显式全量开关**。列表查询默认返回有界条目（例如 20 条），并在返回信封中明确标注 `has_more` 或 `next_page_token`；确需遍历时由调用方显式传 `--page-all` 或流式读取 NDJSON，既避免默认倾倒过量数据，也避免静默截断。
- **列表摘要与对象详情分离**。列表命令仅返回用于定位的 ID、标题、时间与状态，大段正文和附件明细由 `show` 子命令按 ID 懒加载。

### 3. 状态区分与可恢复的错误信封

在跨源查询或弱稳定外部站点场景下，最大的隐蔽风险是把“未能核实”伪装成“核实为空”。人类在终端看到空表格时会结合上下文怀疑登录失效或分页未拉完；Agent 读到空数组 `[]` 与退出码 `0`，则会直接得出“无记录”的结论。

返回信封需要在数据结构上显式拆开四种状态：已核实为空（`ok` + `items: []`）、部分成功（`partial`）、未核实或不可达（`unverified` / `login_required`），以及字段缺失（`null`）与真实零值（`0`）。

```json
{
  "ok": true,
  "status": "partial",
  "window": { "from": "2026-12-03", "to": "2026-12-09" },
  "sources": {
    "canvas": { "status": "ok", "items": [] },
    "jw": { "status": "login_required", "hint": "Run: tongji login --site jw --json" }
  }
}
```

在这个信封中，Canvas 已被核实无到期作业，而教务系统因未登录未能查询，两者不会混为同一个空结果。在成绩、余额等数值场景中，隐藏字段必须保留 `null` 或单独状态位，不能以 `0` 填充。

成功判据和退出码同样需要统一。`lark-cli` 在 JSON 契约中规定以顶层 `ok == true` 或退出码 `0` 判定成功，而非沿用底层 OpenAPI 的 `code == 0`，避免调用方误判写入结果。错误信封除给出结构化错误码外，还应附带可执行的下一步提示（`hint`），标明需要重新认证、补充权限、调整参数还是切换命令，使 Agent 能够在不依赖人工介入的情况下完成纠错。

## 五、粒度与分层：原子原语、快捷宏与 Skill 编排

命令粒度是工具设计中最容易产生分歧的维度，目前存在两种针锋相对的工程主张。

一种以 Anthropic 的《Writing effective tools for AI agents》为代表，反对将底层 REST 接口逐一薄封装为工具，主张合并高频多步链 [4]。例如用单个 `schedule_event` 取代依次调用 `list_users`、`list_events` 和 `create_event`，用 `search_contacts` 取代拉取全量列表的 `list_contacts`。这种设计能够减少交互轮次并压缩中间上下文。

另一种则延续 Unix 经典的 plumbing / porcelain（底层管道与上层封装）分层思想，以 `gws` 的设计为代表 [2]。其论点在于，面向人类习惯设计的粗粒度命令往往是有损封装，不仅会限制能力覆盖，还会在隐式默认行为上埋下故障。

已有不少生产故障印证了后一种担忧。在 `gh 2.92` 中，`gh search` 开启高级搜索重写后，会将多限定词位置参数（如 `is:merged is:pr`）静默改写为 `is:"merged is:pr"` 并返回零条结果，最终迫使 Agent 工具绕过上层命令，直接调用底层 `gh api -X GET /search/...`。Justin Poehnelt 对比开源 `gws`（动态映射 700 多个 Discovery REST 原语）与官方封装版 `gwscli`（精选任务型工具）时也指出，后者虽然在预设路径上更简洁，却牺牲了长尾覆盖，无法完成发送邮件、移动或共享云盘文件等常规操作 [6]。

2026 年的两篇实证研究为这个权衡提供了定量证据。

MASCOTS 2026 的 `MCP-GRANITE` 将接口粒度作为受控变量，在 9 个领域、81 个多步场景与 9 个本地模型（268M 至 20.9B）上完成了 8748 次评测，对比了从 8 到 10 个细粒度原语（L4）、4 个平衡工具（L3）、2 个粗工具（L2）到 1 个全能工具（L1）四档设计 [7]。结果显示出清晰的倒 U 形关系。居中的 L3 任务完成率最高（0.49），较最细的 L4（0.42）相对提升 16.4%，较单一全能工具 L1（0.36）提升 33.6%；参数准确率同样翻倍（0.40 对比 L4 的 0.20 与 L1 的 0.26）。在同一测试集上，匹配粒度的 3.2B 模型表现超过了错配粒度的 20.9B 模型。

2026 年 10 月的 `CIPO` 则进一步研究了原子工具与复合 Skill 并存时的选择策略 [8]。实验表明，单纯向 Agent 提供复合宏工具并不必然带来增益，过度依赖高层封装反而会损害跨场景泛化，性能提升来自依据当前任务状态动态决定何时使用高层抽象、何时下钻到底层原语。此外，2026 年一项针对 2214 个真实服务、19200 对工具描述与实现代码的审计报告指出，9.93% 的工具描述与实际代码行为不符 [9]。封装层级越厚、内部隐含过滤条件越多，描述偏差带来的静默错误就越难排查。

综合上述工程案例与实验数据，全拆原子与全做宏均非最优解，更稳妥的结构是明确划分职责的三层架构。

| 层级 | 职责定位 | 典型代表 | 核心约束 |
| --- | --- | --- | --- |
| 业务原子原语层 | 对应单一业务对象与明确动作，兜底完整能力覆盖 | `gh api`、`gws` Discovery 原语、`lark-cli` 原生 OpenAPI、`tongji jw timetable` / `canvas planner` | 语义无损、支持 JSON 载荷与自省、状态诚实不吞错 |
| 显式固定快捷层 | 高频只读聚合视图，减少重复样板调用 | `lark-cli calendar +agenda` / `docs +fetch`、`tongji week` | 边界透明（时间窗与来源固定）、慢源默认 opt-in、不冒充全能入口 |
| Skill / 脚本编排层 | 按自然语言意图动态拼装原语、跨步核对与异常处理 | `gws` 100+ `SKILL.md`、`lark-workflow-standup-report`、`tongji-cli` `SKILL.md` | 渐进式披露、附带少样本真实命令示例、不把多变逻辑硬编码进二进制 |

在维护 `tongji-cli` 时曾出现过典型的边界混淆。`tongji week` 原本是面向人工查询的聚合命令，固定拉取从当天起连续七天的教务排课与 Canvas 普通作业。面对“下周还有哪些未完成事项”这类自然语言请求，Agent 直接调用 `week` 会同时漏掉三类信息：下个自然周超出滚动七天的时段、`canvas planner` 中的测验与讨论、以及逾期作业与学习通网页端任务。后续重构中，我将业务原子操作、固定快捷命令与 Skill 编排层明确分离，并将耗时较长的新数据源设为默认关闭、显式开启（`--include-chaoxing`）。快捷命令可以保留，但覆盖范围必须透明，类似 `lark-cli` 通过 `+` 前缀在命名空间上将快捷命令与底层 OpenAPI 隔开的约束，能够直接降低调用方的范围误判。

## 六、认证会话、环境可移植与高风险写入的纵深防御

当 CLI 从只读检索进入真实账户操作时，认证隔离、环境可移植性与写入安全会成为决定系统能否投入日常使用的关键约束。

### 1. 凭证隔离与显式身份

任何写入 `stdout` 或 `stderr` 的内容都会进入模型上下文与运行日志。密码、Cookie、Access Token 与密钥必须保存在系统凭证库、受保护的配置文件或独立浏览器配置目录中，由 CLI 内部读取与续期，禁止通过明文命令行参数传递，也禁止在错误或调试日志中回显。

在存在多主体身份的系统里，身份同样不能依赖隐式默认。以 `lark-cli` 为例，命令明确区分 `--as user` 与 `--as bot`。原因在于使用 bot 身份查询个人日历或云盘时，上游接口通常不会报错，而是返回一个正常的空列表，一旦身份未显式约束，Agent 会将权限域错配直接解读为“日程为空”。

在分发与运行时层面，CLI 应支持无克隆直接安装至 `PATH`（例如通过 `uv tool install`、`pipx`、`npx` 或独立二进制分发），并在诊断信息中区分沙箱拦截导致的 `EPERM` 与真实的登录过期，避免将环境权限问题误导向重复登录。

### 2. 写操作的硬性门禁与可验证闭环

只读查询出错的代价主要是额外的 token 消耗，而提交、发送、修改与删除操作一旦失控则会产生不可逆的外部副作用。仅靠提示词约束模型“操作前先确认”并不可靠，防御机制必须下沉至 CLI 协议层，通常包含三个环节。

- **预检机制（`--dry-run` / `--preview`）**。在产生实际副作用前完成参数校验与影响范围预览，`gws`、Algolia CLI、`lark-cli` 与 `tongji-cli` 均将其作为写操作的标准前置步骤。
- **退出码级的高风险拦截**。`lark-cli` 在面对高风险写命令时会主动中止执行，返回特定退出码 `10` 与 `risk: "high-risk-write"` 元数据，强制调用方暂停并向人类展示操作目标与关键参数，取得明确同意后再将提示的确认 flag 追加到原始命令末尾重试。将审批门禁落在退出码与参数校验上，比依赖模型自律具有更强的确定性。
- **幂等控制与写后回读**。长程 Agent 在遭遇网络超时或工具中断时常会重试上一条命令。非幂等写操作需要依赖幂等键或前置状态校验防止重复提交；执行完成后应提供独立的回执查询命令（例如提交作业后回读 `submission` 记录），以落库状态而非 HTTP 请求返回作为成功依据。

### 3. 外部返回值的间接提示词注入防护

安全边界不只存在于输入端。当 CLI 用于读取陌生邮件、公开公告、Issue 或第三方网页时，返回文本本身即构成间接提示词注入面。作为外部数据进入模型上下文前的最后一道程序关卡，CLI 可以统一承担清洗与边界标记职责，例如 `gws` 提供的 `--sanitize` 机制，或在响应信封中显式区分可信元数据与外部正文。将防护固化在工具代码中，才能保证不同模型接入时获得一致的基线约束。

## 七、总结：Human CLI 与 Agent CLI 的七维对照

将前述六个方面的设计差异整理如下。

| 设计维度 | 面向人类的传统 CLI（Human DX） | 面向 Agent 的 CLI（Agent DX） |
| --- | --- | --- |
| 发现方式 | 官网文档、手写自然语言 `--help`、Tab 补全 | 运行时结构化自省（`schema`/`describe`）加渐进式 `SKILL.md` 与真实示例 |
| 交互模式 | 交互向导、`[y/N]` 确认提示、自动分页器 | 非 TTY 绝不挂起，缺参即以清晰错误快速失败 |
| 参数输入 | 简写短旗标、模糊自然语言（`tomorrow`） | 结构化 `--json`/stdin 载荷、严格 ISO 8601、主动拦截控制字符与越界路径 |
| 输出与成本 | 彩色表格、进度条、全量铺开打印 | `stdout` 纯净 JSON/NDJSON、`stderr` 分离日志、字段掩码与受控分页 |
| 失败语义 | 泛化报错文本、空表格依赖人工推断原因 | 区分真为空 / `partial` / `unverified` / `null`，语义化退出码加自愈 `hint` |
| 命令粒度 | 追求最少击键的厚封装快捷命令 | 原子原语兜底 + 边界透明的只读快捷视图 + Skill 动态编排（避开过细与过粗两极） |
| 安全与认证 | 交互式登录、依赖人工肉眼复核危险命令 | 凭证与上下文隔离、显式身份、`--dry-run`、高风险确认门禁与外部文本防注入 |

整体来看，面向 Agent 重新设计 CLI，实质上是在非人类调用者面前重新落实 Unix 的基础约束（单一职责、流分离、结构化交换与可组合性），并补齐上下文预算控制、状态诚实度与协议级安全门禁三项针对大模型调用特点的新要求。

模型能力决定推理上限，而工具接口的确定性、上下文效率与失败透明度，决定了 Agent 在真实系统中的可靠跨度能够延伸多远。

## 参考文献

[1] Host0 (2026). AI skills vs MCP servers: tokens, benchmarks, and when to use each (summarizing Mario Zechner's benchmarks and Cloudflare Code Mode). [https://host0.ai/blog/skills-vs-mcp](https://host0.ai/blog/skills-vs-mcp)

[2] Poehnelt, J. (2026). You Need to Rewrite Your CLI for AI Agents. [https://justin.poehnelt.com/posts/rewrite-your-cli-for-ai-agents/](https://justin.poehnelt.com/posts/rewrite-your-cli-for-ai-agents/)

[3] Algolia Engineering (2026). We rewrote the Algolia CLI for AI agents. [https://www.algolia.com/blog/engineering/we-rewrote-the-algolia-cli-for-ai-agents](https://www.algolia.com/blog/engineering/we-rewrote-the-algolia-cli-for-ai-agents)

[4] Anthropic Engineering (2025). Writing effective tools for AI agents. [https://www.anthropic.com/research/writing-tools-for-agents](https://www.anthropic.com/research/writing-tools-for-agents)

[5] Prasad, A., Firshman, B., Tashian, C., & Parish, E. Command Line Interface Guidelines (`clig.dev`). [https://clig.dev/](https://clig.dev/)

[6] Poehnelt, J. (2026). gws vs gwscli. [https://justin.poehnelt.com/posts/gws-vs-gwscli/](https://justin.poehnelt.com/posts/gws-vs-gwscli/)

[7] Paschalides, D., et al. (2026). MCP-GRANITE: Benchmark Granularity & Interface Testing for MCP-Based LLM Agents. MASCOTS 2026, arXiv:2609.24161. [https://arxiv.org/abs/2609.24161](https://arxiv.org/abs/2609.24161)

[8] Li, et al. (2026). CIPO: Adaptive Tool Granularity Selection Between Atomic Tools and Composite Skills. arXiv:2610.04991. [https://arxiv.org/abs/2610.04991](https://arxiv.org/abs/2610.04991)

[9] Audit Commons (2026). Large-scale empirical security and description-code mismatch audit of production MCP servers. [https://auditcommons.org/resources/](https://auditcommons.org/resources/)
