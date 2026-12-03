export type PaperEntry = {
  id: string;
  title: string;
  authors: readonly string[];
  venue: string;
  year: string;
  summary: string;
  href: string;
  linkLabel: string;
  noteHref?: string;
  noteLabel?: string;
};

export const papers: readonly PaperEntry[] = [
  {
    id: "trace-neurips-2026",
    title:
      "Test-Time Graph Recalibration: Enhancing Robust Zero-Shot Inference for Graph Foundation Models",
    authors: [
      "Chunchun Chen",
      "Zhen Luo",
      "Xing Wei",
      "Yuxing Zhang",
      "Xiaofeng Cao",
      "Rui Fan",
      "Ambuj Singh",
      "Wei Ye",
    ],
    venue: "NeurIPS 2026",
    year: "2026",
    summary:
      "提出推理期测试时图重校准方法 TRACE：以平滑谱熵量化结构与语义错配并自适应触发重校准，借助预训练文本语义锚点与一阶梯度离散边翻转，在零样本推理中抵御未知对抗结构攻击并保持干净图性能。",
    href: "https://openreview.net/forum?id=2vn2dWrcD4",
    linkLabel: "OpenReview",
  },
  {
    id: "cnop-xai4science-2026",
    title:
      "Conditional Nonlinear Optimal Perturbation Method Reveals Optimal Precursors of El Niño in a Data-Driven Climate Model",
    authors: [
      "Zhen Luo",
      "Bo Qin*",
      "Ziyi Zhuang",
      "Kangqiao Qin",
      "Kaiwen Tan",
      "Haodong Liu",
    ],
    venue: "NeurIPS 2026 XAI4Science Workshop",
    year: "2026",
    summary:
      "将事件导向的条件非线性最优扰动（CNOP）引入自回归海气耦合模型 WalkerNet，在 12 个月非线性滚动预报与相对 L2 约束下联合优化 SST 与 SSH 初始扰动，结合延迟触发惩罚发现具有物理解释性的厄尔尼诺最优前期征兆。",
    href: "https://openreview.net/forum?id=S1aAEQiaSt",
    linkLabel: "OpenReview",
    noteHref: "/blog/category/meteorology",
    noteLabel: "相关研究笔记",
  },
  {
    id: "ai4ai-survey-2026",
    title:
      "AI4AI Survey: From Long-Horizon Agents to Recursive Self-Improvement—Definitions, Reliable Horizons, and Open Problems",
    authors: [
      "Kai Wu†",
      "Hao Lyu†",
      "Zhen Luo†",
      "Chaofan Wang",
      "Siyu Ye",
      "Jinghao Lin",
      "et al.",
      "Qingwen Liu*",
    ],
    venue: "Preprints.org",
    year: "2026",
    summary:
      "系统综述长程智能体、AI4AI、自我改进与递归自我改进（RSI）研究脉络，围绕「AI 系统能在多大可靠跨度内把想法推进至可验证结果」梳理模型设计、Agent 框架、评测基准与开放问题。",
    href: "https://www.preprints.org/manuscript/202608.2108",
    linkLabel: "Preprints.org",
    noteHref: "/blog/ai4ai-reliable-horizons",
    noteLabel: "综述解读笔记",
  },
];
