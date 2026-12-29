import type { BlogPostMeta } from "../../lib/blog.ts";

import { siteConfig } from "../../config/site.ts";
import { escapeAttr, escapeHtml } from "./escape.ts";
import { githubIcon, mailIcon, windIcon } from "./icons.ts";

const journeyItems = [
  {
    period: "实习",
    title: "ByteDance（字节跳动）",
    detail: "上海 · 抖音 AI · Agent",
  },
  {
    period: "本科在读",
    title: "同济大学",
    detail: "国豪书院 · 软件工程（精英班）",
  },
] as const;

export function renderHomeMain(recentPosts: readonly BlogPostMeta[]): string {
  const postRows = recentPosts
    .map((post) => {
      const badge = post.source
        ? `<span class="antfu-post-row__badge">${escapeHtml(post.source)}</span>`
        : "";

      return `<li class="antfu-post-row">
  <a class="antfu-post-row__link" href="/blog/${escapeAttr(post.slug)}" data-vt-dir="forward" data-vt-slug="${escapeAttr(post.slug)}">
    <span class="antfu-post-row__title" data-vt-post="${escapeAttr(post.slug)}">${escapeHtml(post.title)}</span>
    <span class="antfu-post-row__meta">
      <time datetime="${escapeAttr(post.dateIso)}">${escapeHtml(post.dateDisplay)}</time>
      <span aria-hidden="true">·</span>
      <span>${post.readingMinutes}min</span>
      <span aria-hidden="true">·</span>
      <span class="antfu-post-row__cat">${escapeHtml(post.category.label)}</span>
      ${badge}
    </span>
  </a>
</li>`;
    })
    .join("");

  const journeyRows = journeyItems
    .map(
      (item) => `<div class="journey-row">
  <span class="journey-row__period">${escapeHtml(item.period)}</span>
  <div>
    <p class="journey-row__title">${escapeHtml(item.title)}</p>
    <p class="journey-row__detail">${escapeHtml(item.detail)}</p>
  </div>
</div>`,
    )
    .join("");

  return `<article class="prose-shell home-narrative slide-enter-content">
  <header class="home-id">
    <img alt="${escapeAttr(siteConfig.name)}" class="home-id__avatar" src="/logo.png" width="62" height="62" decoding="async" />
    <div>
      <h1 class="home-id__title">${escapeHtml(siteConfig.name)}</h1>
      <p class="home-id__sub">Tongji University · ByteDance, Shanghai</p>
    </div>
  </header>

  <p class="home-copy">Hello World</p>

  <section class="home-block">
    <div class="block-head">
      <h2>近期笔墨</h2>
      <a class="block-more" href="/blog" data-vt-dir="forward">全部文章 →</a>
    </div>
    <ul class="antfu-post-list home-post-list">${postRows}</ul>
  </section>

  <section class="home-block">
    <div class="block-head">
      <h2>研究脉络</h2>
      <a class="block-more" href="/about" data-vt-dir="forward">更多自述 →</a>
    </div>
    <div class="journey-list">${journeyRows}</div>
  </section>

  <section class="home-block">
    <p class="home-quote">「${escapeHtml(siteConfig.quote)}」</p>
    <div class="social-pills">
      <a class="social-pill" href="${escapeAttr(siteConfig.links.github)}" rel="noopener noreferrer" target="_blank">${githubIcon(15)}<span>GitHub</span></a>
      <a class="social-pill" href="${escapeAttr(siteConfig.links.email)}">${mailIcon(15)}<span>Email</span></a>
      <a class="social-pill" href="${escapeAttr(siteConfig.links.cnop)}" rel="noopener noreferrer" target="_blank">${windIcon(15)}<span>CNOP</span></a>
    </div>
  </section>
</article>`;
}
