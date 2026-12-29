import type { BlogPostMeta } from "../../lib/blog.ts";
import {
  blogCategories,
  type BlogCategoryKey,
} from "../../lib/blog-categories.ts";
import { escapeAttr, escapeHtml } from "./escape.ts";
import { searchIcon } from "./icons.ts";

const STAGE_META: Record<
  "all" | BlogCategoryKey,
  { title: string; lead: string }
> = {
  all: {
    title: "文章",
    lead: "记录 Agent、气象动力学、Shijie 与日常思考。",
  },
  agent: {
    title: "Agent",
    lead: "多智能体通信、评测基准、工作流设计与递归自我改进笔记。",
  },
  meteorology: {
    title: "气象学",
    lead: "条件非线性最优扰动（CNOP）、流形约束优化与气候模式偏差订正笔记。",
  },
  misc: {
    title: "杂谈",
    lead: "日记、随笔、读博前夕的困惑与零散的顿悟。",
  },
  shijie: {
    title: "Shijie",
    lead: "记录和 Shijie 在一起的日常与恋爱点滴。",
  },
};

const TAB_ORDER: ReadonlyArray<"all" | BlogCategoryKey> = [
  "all",
  ...blogCategories.map((category) => category.key),
];

export function renderBlogIndexMain(
  allPosts: readonly BlogPostMeta[],
  activeCategory?: BlogCategoryKey,
): string {
  const currentKey: "all" | BlogCategoryKey = activeCategory ?? "all";
  const currentTabIndex = TAB_ORDER.indexOf(currentKey);
  const stageInfo = STAGE_META[currentKey];

  const scopedPosts = activeCategory
    ? allPosts.filter((post) => post.category.key === activeCategory)
    : allPosts;

  const countByCategory = (key: BlogCategoryKey) =>
    allPosts.filter((post) => post.category.key === key).length;

  const directionFor = (targetKey: "all" | BlogCategoryKey) => {
    const targetIndex = TAB_ORDER.indexOf(targetKey);

    if (targetIndex === currentTabIndex) {
      return "fade";
    }

    return targetIndex > currentTabIndex ? "tab-right" : "tab-left";
  };

  const tabLinks = [
    `<a${!activeCategory ? ' aria-current="page"' : ""} class="antfu-tabs__link${!activeCategory ? " antfu-tabs__link--active" : ""}" href="/blog" data-tab-key="all" data-vt-dir="${directionFor("all")}"><span>All</span><sup>${allPosts.length}</sup></a>`,
    ...blogCategories.map((category) => {
      const isCurrent = activeCategory === category.key;

      return `<a${isCurrent ? ' aria-current="page"' : ""} class="antfu-tabs__link${isCurrent ? " antfu-tabs__link--active" : ""}" href="/blog/category/${escapeAttr(category.key)}" data-tab-key="${escapeAttr(category.key)}" data-vt-dir="${directionFor(category.key)}"><span>${escapeHtml(category.label)}</span><sup>${countByCategory(category.key)}</sup></a>`;
    }),
  ].join("");

  const tagCounts = new Map<string, number>();

  for (const post of scopedPosts) {
    for (const tag of post.tags) {
      tagCounts.set(tag, (tagCounts.get(tag) || 0) + 1);
    }
  }

  const visibleTags = Array.from(tagCounts.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "zh-CN"))
    .slice(0, 12);

  const tagStripHtml =
    visibleTags.length > 0
      ? `<div class="tag-strip" data-tag-strip>${visibleTags
          .map(
            ([tag, count]) =>
              `<button aria-pressed="false" class="filter-chip" type="button" data-tag-chip="${escapeAttr(tag)}">${escapeHtml(tag)} <span>${count}</span></button>`,
          )
          .join("")}</div>`
      : "";

  const groupedByYear: Array<{ year: string; items: BlogPostMeta[] }> = [];

  for (const post of scopedPosts) {
    const last = groupedByYear.at(-1);

    if (last && last.year === post.year) {
      last.items.push(post);
    } else {
      groupedByYear.push({ year: post.year, items: [post] });
    }
  }

  const archiveHtml = groupedByYear
    .map((group) => {
      const rows = group.items
        .map((post) => {
          const searchBlob = `${post.title} ${post.excerpt} ${post.tags.join(" ")}`
            .toLowerCase()
            .replace(/\s+/g, " ")
            .trim();
          const catMeta = !activeCategory
            ? `<span aria-hidden="true">·</span><span class="antfu-post-row__cat">${escapeHtml(post.category.label)}</span>`
            : "";
          const badge = post.source
            ? `<span class="antfu-post-row__badge">${escapeHtml(post.source)}</span>`
            : "";
          const inlineTags =
            post.tags.length > 0
              ? `<div class="antfu-post-row__tags">${post.tags
                  .slice(0, 3)
                  .map(
                    (tag) =>
                      `<button class="inline-tag" type="button" data-inline-tag="${escapeAttr(tag)}">#${escapeHtml(tag)}</button>`,
                  )
                  .join("")}</div>`
              : "";

          return `<li class="antfu-post-row" data-post-slug="${escapeAttr(post.slug)}" data-tags="${escapeAttr(JSON.stringify(post.tags))}" data-search="${escapeAttr(searchBlob)}">
  <a class="antfu-post-row__link" href="/blog/${escapeAttr(post.slug)}" data-vt-dir="forward" data-vt-slug="${escapeAttr(post.slug)}">
    <span class="antfu-post-row__title" data-vt-post="${escapeAttr(post.slug)}">${escapeHtml(post.title)}</span>
    <span class="antfu-post-row__meta">
      <time datetime="${escapeAttr(post.dateIso)}">${escapeHtml(post.dateDisplay.slice(5))}</time>
      <span aria-hidden="true">·</span>
      <span>${post.readingMinutes}min</span>
      ${catMeta}${badge}
    </span>
  </a>
  ${inlineTags}
</li>`;
        })
        .join("");

      return `<div class="year-group" data-year-group="${escapeAttr(group.year)}">
  <div aria-hidden="true" class="year-watermark">${escapeHtml(group.year)}</div>
  <ul class="antfu-post-list">${rows}</ul>
</div>`;
    })
    .join("");

  const initiallyEmpty = scopedPosts.length === 0;

  return `<section class="prose-shell blog-index" data-blog-index data-active-category="${escapeAttr(currentKey)}" data-total-posts="${scopedPosts.length}">
  <header class="blog-stage">
    <h1 class="blog-stage__title">${escapeHtml(stageInfo.title)}</h1>
    <p class="blog-stage__lead">${escapeHtml(stageInfo.lead)}</p>
  </header>

  <nav aria-label="博客分类" class="antfu-tabs" data-blog-tabs>
    <span aria-hidden="true" class="tab-pill" data-tab-pill></span>
    ${tabLinks}
  </nav>

  <div class="blog-filter-bar">
    <label class="blog-search">
      ${searchIcon(14)}
      <input aria-label="搜索文章" autocomplete="off" class="blog-search__input" placeholder="搜索标题或标签…" type="search" data-blog-search />
      <kbd aria-hidden="true" class="blog-search__kbd">/</kbd>
    </label>

    <div aria-live="polite" class="blog-filter-status" data-filter-status hidden>
      <span data-filter-count></span>
      <button class="filter-chip filter-chip--active" type="button" data-extra-tag-chip hidden></button>
      <button class="filter-chip" type="button" data-clear-filters>清除筛选</button>
    </div>
  </div>

  ${tagStripHtml}

  <div class="year-archive" data-year-archive${initiallyEmpty ? " hidden" : ""}>${archiveHtml}</div>

  <div class="dark-empty" data-blog-empty${initiallyEmpty ? "" : " hidden"}>
    <p data-blog-empty-msg>${initiallyEmpty ? "这个分类暂未收录文章。" : "没有匹配的文章。"}</p>
    <button class="ghost-btn" type="button" data-clear-filters${initiallyEmpty ? " hidden" : ""}>清除筛选</button>
  </div>
</section>`;
}
