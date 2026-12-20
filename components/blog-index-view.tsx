import type { BlogPostMeta } from "@/lib/blog";
import type { BlogCategoryKey } from "@/lib/blog-categories";

import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import clsx from "clsx";
import { useRouter } from "next/router";

import { SearchIcon } from "@/components/icons";
import { TransitionLink } from "@/components/transition-link";
import { blogCategories } from "@/lib/blog-categories";
import {
  getTransitionPostSlug,
  prefersReducedMotion,
  subscribeTransitionSlug,
} from "@/lib/view-transition";

type BlogIndexViewProps = {
  posts: BlogPostMeta[];
  activeCategory?: BlogCategoryKey;
};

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

let lastTabPillRect: {
  left: number;
  top: number;
  width: number;
  height: number;
} | null = null;
let lastTabExitAt = 0;

export function BlogIndexView({ posts, activeCategory }: BlogIndexViewProps) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const [transitionSlug, setTransitionSlug] = useState<string | null>(() =>
    getTransitionPostSlug(),
  );
  const tabsRef = useRef<HTMLElement>(null);
  const tabPillRef = useRef<HTMLSpanElement>(null);
  const tabPillAnimRef = useRef<Animation | null>(null);
  const listRootRef = useRef<HTMLDivElement>(null);
  const prevRowTopsRef = useRef<Map<string, number>>(new Map());

  const currentKey: "all" | BlogCategoryKey = activeCategory ?? "all";
  const currentTabIndex = TAB_ORDER.indexOf(currentKey);
  const stageInfo = STAGE_META[currentKey];

  useEffect(
    () =>
      subscribeTransitionSlug(() => {
        setTransitionSlug(getTransitionPostSlug());
      }),
    [],
  );

  useEffect(() => {
    const queryTag =
      typeof router.query.tag === "string" ? router.query.tag : null;

    setSelectedTag(queryTag);
    prevRowTopsRef.current.clear();
  }, [activeCategory, router.query.tag]);

  const scopedPosts = useMemo(
    () =>
      activeCategory
        ? posts.filter((post) => post.category.key === activeCategory)
        : posts,
    [posts, activeCategory],
  );

  const allTagCounts = useMemo(() => {
    const counts = new Map<string, number>();

    for (const post of scopedPosts) {
      for (const tag of post.tags) {
        counts.set(tag, (counts.get(tag) || 0) + 1);
      }
    }

    return Array.from(counts.entries()).sort(
      (a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "zh-CN"),
    );
  }, [scopedPosts]);

  const visibleTagCounts = useMemo(
    () => allTagCounts.slice(0, 12),
    [allTagCounts],
  );

  const activeTag =
    selectedTag && allTagCounts.some(([tag]) => tag === selectedTag)
      ? selectedTag
      : null;

  const filteredPosts = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();

    return scopedPosts.filter((post) => {
      if (activeTag && !post.tags.includes(activeTag)) {
        return false;
      }

      if (!normalizedQuery) {
        return true;
      }

      return (
        post.title.toLowerCase().includes(normalizedQuery) ||
        post.excerpt.toLowerCase().includes(normalizedQuery) ||
        post.tags.some((tag) => tag.toLowerCase().includes(normalizedQuery))
      );
    });
  }, [scopedPosts, activeTag, query]);

  const groupedByYear = useMemo(() => {
    const groups: Array<{ year: string; items: BlogPostMeta[] }> = [];

    for (const post of filteredPosts) {
      const last = groups.at(-1);

      if (last && last.year === post.year) {
        last.items.push(post);
      } else {
        groups.push({ year: post.year, items: [post] });
      }
    }

    return groups;
  }, [filteredPosts]);

  const countByCategory = (key: BlogCategoryKey) =>
    posts.filter((post) => post.category.key === key).length;

  // Pattern g: shared elastic indicator across All and blog categories
  useLayoutEffect(() => {
    const nav = tabsRef.current;
    const pill = tabPillRef.current;

    if (!nav || !pill) {
      return;
    }

    const syncTabPill = (animate: boolean) => {
      const activeLink = nav.querySelector<HTMLElement>(
        ".antfu-tabs__link--active",
      );

      if (!activeLink) {
        pill.style.opacity = "0";

        return;
      }

      const navRect = nav.getBoundingClientRect();
      const linkRect = activeLink.getBoundingClientRect();
      const next = {
        left: linkRect.left - navRect.left,
        top: linkRect.top - navRect.top,
        width: linkRect.width,
        height: linkRect.height,
      };
      const fromRecentTab =
        lastTabExitAt === 0 || Date.now() - lastTabExitAt < 450;
      const prev = fromRecentTab ? lastTabPillRect : null;

      tabPillAnimRef.current?.cancel();
      pill.style.opacity = "1";
      pill.style.width = `${next.width}px`;
      pill.style.height = `${next.height}px`;
      pill.style.transform = `translate3d(${next.left}px, ${next.top}px, 0)`;

      if (
        animate &&
        prev &&
        !prefersReducedMotion() &&
        (Math.abs(next.left - prev.left) > 1 ||
          Math.abs(next.top - prev.top) > 1)
      ) {
        const sxStart = prev.width / Math.max(1, next.width);

        tabPillAnimRef.current = pill.animate(
          [
            {
              transform: `translate3d(${prev.left}px, ${prev.top}px, 0) scaleX(${sxStart})`,
            },
            {
              transform: `translate3d(${next.left}px, ${next.top}px, 0) scaleX(1)`,
            },
          ],
          {
            duration: 280,
            easing: "cubic-bezier(0.32, 0.72, 0, 1)",
          },
        );
      }

      lastTabPillRect = next;
      lastTabExitAt = 0;
    };

    let cancelled = false;

    syncTabPill(true);
    const onResize = () => syncTabPill(false);

    window.addEventListener("resize", onResize);
    void document.fonts?.ready.then(() => {
      if (!cancelled) {
        syncTabPill(false);
      }
    });

    return () => {
      cancelled = true;
      lastTabExitAt = Date.now();
      window.removeEventListener("resize", onResize);
    };
  }, [currentKey]);

  // Pattern d & h: FLIP rows smoothly when filtering by query or tag
  useLayoutEffect(() => {
    const root = listRootRef.current;

    if (!root) {
      prevRowTopsRef.current.clear();

      return;
    }

    const rows = Array.from(
      root.querySelectorAll<HTMLElement>("[data-post-slug]"),
    );
    const nextTops = new Map<string, number>();

    rows.forEach((row) => {
      const slug = row.dataset.postSlug;

      if (slug) {
        nextTops.set(slug, row.getBoundingClientRect().top);
      }
    });

    if (!prefersReducedMotion() && prevRowTopsRef.current.size > 0) {
      rows.forEach((row) => {
        const slug = row.dataset.postSlug;

        if (!slug) {
          return;
        }

        const prevTop = prevRowTopsRef.current.get(slug);
        const nextTop = nextTops.get(slug);

        if (prevTop !== undefined && nextTop !== undefined) {
          const deltaY = prevTop - nextTop;

          if (Math.abs(deltaY) > 1) {
            row.animate(
              [
                { transform: `translate3d(0, ${deltaY}px, 0)` },
                { transform: "translate3d(0, 0, 0)" },
              ],
              {
                duration: 280,
                easing: "cubic-bezier(0.32, 0.72, 0, 1)",
              },
            );
          }
        } else {
          row.animate(
            [
              { opacity: 0, transform: "translate3d(0, 8px, 0)" },
              { opacity: 1, transform: "translate3d(0, 0, 0)" },
            ],
            {
              duration: 240,
              easing: "cubic-bezier(0.32, 0.72, 0, 1)",
            },
          );
        }
      });
    }

    prevRowTopsRef.current = nextTops;
  }, [filteredPosts]);

  const directionFor = (targetKey: "all" | BlogCategoryKey) => {
    const targetIndex = TAB_ORDER.indexOf(targetKey);

    if (targetIndex === currentTabIndex) {
      return "fade" as const;
    }

    return targetIndex > currentTabIndex
      ? ("tab-right" as const)
      : ("tab-left" as const);
  };

  return (
    <section className="prose-shell blog-index">
      <header className="blog-stage">
        <h1 className="blog-stage__title">{stageInfo.title}</h1>
        <p className="blog-stage__lead">{stageInfo.lead}</p>
      </header>

      <nav ref={tabsRef} aria-label="博客分类" className="antfu-tabs">
        <span ref={tabPillRef} aria-hidden="true" className="tab-pill" />
        <TransitionLink
          aria-current={!activeCategory ? "page" : undefined}
          className={clsx(
            "antfu-tabs__link",
            !activeCategory && "antfu-tabs__link--active",
          )}
          direction={directionFor("all")}
          href="/blog"
        >
          <span>All</span>
          <sup>{posts.length}</sup>
        </TransitionLink>

        {blogCategories.map((category) => {
          const isCurrent = activeCategory === category.key;

          return (
            <TransitionLink
              key={category.key}
              aria-current={isCurrent ? "page" : undefined}
              className={clsx(
                "antfu-tabs__link",
                isCurrent && "antfu-tabs__link--active",
              )}
              direction={directionFor(category.key)}
              href={`/blog/category/${category.key}`}
            >
              <span>{category.label}</span>
              <sup>{countByCategory(category.key)}</sup>
            </TransitionLink>
          );
        })}
      </nav>

      <div className="blog-filter-bar">
        <label className="blog-search">
          <SearchIcon size={14} />
          <input
            aria-label="搜索文章"
            className="blog-search__input"
            placeholder="搜索标题或标签…"
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>

        {activeTag ? (
          <button
            className="filter-chip filter-chip--active"
            type="button"
            onClick={() => setSelectedTag(null)}
          >
            #{activeTag} ×
          </button>
        ) : null}
      </div>

      {visibleTagCounts.length > 0 ? (
        <div className="tag-strip">
          {visibleTagCounts.map(([tag, count]) => (
            <button
              key={tag}
              className={clsx(
                "filter-chip",
                activeTag === tag && "filter-chip--active",
              )}
              type="button"
              onClick={() =>
                setSelectedTag((current) => (current === tag ? null : tag))
              }
            >
              {tag} <span>{count}</span>
            </button>
          ))}
        </div>
      ) : null}

      {groupedByYear.length > 0 ? (
        <div ref={listRootRef} className="year-archive">
          {groupedByYear.map((group) => (
            <div key={group.year} className="year-group">
              <div aria-hidden="true" className="year-watermark">
                {group.year}
              </div>

              <ul className="antfu-post-list">
                {group.items.map((post) => (
                  <li
                    key={post.slug}
                    className="antfu-post-row"
                    data-post-slug={post.slug}
                  >
                    <TransitionLink
                      className="antfu-post-row__link"
                      direction="forward"
                      href={`/blog/${post.slug}`}
                      transitionSlug={post.slug}
                    >
                      <span
                        className="antfu-post-row__title"
                        style={
                          transitionSlug === post.slug
                            ? ({
                                viewTransitionName: "post-title",
                              } as CSSProperties)
                            : undefined
                        }
                      >
                        {post.title}
                      </span>
                      <span className="antfu-post-row__meta">
                        <time dateTime={post.dateIso}>
                          {post.dateDisplay.slice(5)}
                        </time>
                        <span aria-hidden="true">·</span>
                        <span>{post.readingMinutes}min</span>
                        {!activeCategory ? (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="antfu-post-row__cat">
                              {post.category.label}
                            </span>
                          </>
                        ) : null}
                        {post.source ? (
                          <span className="antfu-post-row__badge">
                            {post.source}
                          </span>
                        ) : null}
                      </span>
                    </TransitionLink>

                    {post.tags.length > 0 ? (
                      <div className="antfu-post-row__tags">
                        {post.tags.slice(0, 3).map((tag) => (
                          <button
                            key={tag}
                            className={clsx(
                              "inline-tag",
                              activeTag === tag && "inline-tag--active",
                            )}
                            type="button"
                            onClick={() =>
                              setSelectedTag((current) =>
                                current === tag ? null : tag,
                              )
                            }
                          >
                            #{tag}
                          </button>
                        ))}
                      </div>
                    ) : null}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      ) : (
        <div className="dark-empty">
          <p>
            {query || activeTag ? "没有匹配的文章。" : "这个分类暂未收录文章。"}
          </p>
          {query || activeTag ? (
            <button
              className="ghost-btn"
              type="button"
              onClick={() => {
                setQuery("");
                setSelectedTag(null);
              }}
            >
              清除筛选
            </button>
          ) : null}
        </div>
      )}
    </section>
  );
}
