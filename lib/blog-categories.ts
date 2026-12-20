export type BlogCategoryKey = "agent" | "meteorology" | "misc" | "shijie";

export type BlogCategory = {
  key: BlogCategoryKey;
  label: string;
  description: string;
  aliases: readonly string[];
};

export type BlogCategorySummary = Pick<BlogCategory, "key" | "label">;

export const blogCategories = [
  {
    key: "agent",
    label: "Agent",
    description: "智能体系统、评测与工作流笔记。",
    aliases: ["agent", "agents", "ai agent", "智能体"],
  },
  {
    key: "meteorology",
    label: "气象学",
    description: "CNOP、气候模式偏差订正与 AI 气象研究。",
    aliases: ["meteorology", "气象学", "气象", "cnop", "climate", "weather"],
  },
  {
    key: "misc",
    label: "杂谈",
    description: "日记、随笔与零散思考。",
    aliases: [
      "misc",
      "杂谈",
      "随笔",
      "日记",
      "essay",
      "diary",
      "notes",
      "tech",
      "技术",
    ],
  },
  {
    key: "shijie",
    label: "Shijie",
    description: "记录和 Shijie 在一起的日常与恋爱点滴。",
    aliases: ["shijie"],
  },
] as const satisfies readonly BlogCategory[];

export const legacyCategoryRedirects: Record<
  string,
  { targetCategory: BlogCategoryKey | null; href: string }
> = {
  tech: { targetCategory: null, href: "/blog" },
  diary: { targetCategory: "misc", href: "/blog/category/misc" },
  essay: { targetCategory: "misc", href: "/blog/category/misc" },
};

export function getBlogCategory(categoryKey: string) {
  return blogCategories.find((category) => category.key === categoryKey);
}

export function getBlogCategoryPaths() {
  return [
    ...blogCategories.map((category) => category.key),
    ...Object.keys(legacyCategoryRedirects),
  ];
}

export function resolveBlogCategory(
  rawCategory: string | undefined,
  tags: string[],
): BlogCategorySummary {
  const candidates = [rawCategory, ...tags]
    .filter((item): item is string => Boolean(item?.trim()))
    .map((item) => item.trim().toLowerCase());

  if (rawCategory?.trim()) {
    const normalized = rawCategory.trim().toLowerCase();
    const exact = blogCategories.find(
      (category) =>
        category.key === normalized ||
        category.label.toLowerCase() === normalized ||
        category.aliases.some((alias) => alias === normalized),
    );

    if (exact) {
      return { key: exact.key, label: exact.label };
    }
  }

  for (const category of blogCategories) {
    if (category.key === "misc") {
      continue;
    }

    if (
      candidates.some((token) =>
        category.aliases.some((alias) => token.includes(alias)),
      )
    ) {
      return { key: category.key, label: category.label };
    }
  }

  const fallback =
    blogCategories.find((category) => category.key === "misc") ??
    blogCategories[0];

  return { key: fallback.key, label: fallback.label };
}
