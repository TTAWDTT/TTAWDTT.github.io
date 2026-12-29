import type { BlogPost } from "../../lib/blog.ts";

import { escapeAttr, escapeHtml } from "./escape.ts";
import { renderReadingRail } from "./reading-rail.ts";

export function renderBlogPostMain(post: BlogPost): string {
  const isMeteorology = post.category.key === "meteorology";
  const badge = post.source
    ? `<span class="antfu-post-row__badge">${escapeHtml(post.source)}</span>`
    : "";

  const tagsHtml =
    post.tags.length > 0
      ? `<div class="article-tags">${post.tags
          .map(
            (tag) =>
              `<a class="article-tag" href="/blog?tag=${encodeURIComponent(tag)}" data-vt-dir="back"><span aria-hidden="true" class="article-tag__hash">#</span>${escapeHtml(tag)}</a>`,
          )
          .join("")}</div>`
      : "";

  const prevLink = post.prevPost
    ? `<a class="article-pager__link" href="/blog/${escapeAttr(post.prevPost.slug)}" data-vt-dir="tab-left"><span>← 上一篇</span><strong>${escapeHtml(post.prevPost.title)}</strong></a>`
    : `<span aria-hidden="true"></span>`;

  const nextLink = post.nextPost
    ? `<a class="article-pager__link article-pager__link--next" href="/blog/${escapeAttr(post.nextPost.slug)}" data-vt-dir="tab-right"><span>下一篇 →</span><strong>${escapeHtml(post.nextPost.title)}</strong></a>`
    : "";

  // Exact `<div class="blog-content">...</div><nav aria-label="相邻文章" class="article-pager">`
  // adjacency preserved for zhenluo-blog-publish verify_export.py contract.
  return `<div class="article-wrap">
  <article class="prose-shell article-body">
    <div class="article-crumb">
      <a href="/blog/category/${escapeAttr(post.category.key)}" data-vt-dir="back" data-vt-slug="${escapeAttr(post.slug)}">← ${escapeHtml(post.category.label)}</a>
      <span aria-hidden="true">·</span>
      <time datetime="${escapeAttr(post.dateIso)}">${escapeHtml(post.dateDisplay)}</time>
      <span aria-hidden="true">·</span>
      <span>约 ${post.charCount} 字</span>
      <span aria-hidden="true">·</span>
      <span>${post.readingMinutes} min</span>
      ${badge}
    </div>

    <h1 class="blog-article__title" data-article-title data-vt-post="${escapeAttr(post.slug)}">${escapeHtml(post.title)}</h1>

    ${tagsHtml}

    <div class="blog-content">${post.html}</div>
    <nav aria-label="相邻文章" class="article-pager">${prevLink}${nextLink}</nav>

    <div class="cd-back">
      <a href="/blog/category/${escapeAttr(post.category.key)}" data-vt-dir="back" data-vt-slug="${escapeAttr(post.slug)}">&gt; cd ..</a>
    </div>
  </article>
  ${renderReadingRail(post.toc, isMeteorology)}
</div>`;
}
