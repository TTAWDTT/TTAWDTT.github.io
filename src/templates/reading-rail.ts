import type { BlogHeading } from "../../lib/blog.ts";

import { escapeAttr, escapeHtml } from "./escape.ts";
import { arrowUpIcon, tocListIcon } from "./icons.ts";

export function renderReadingRail(
  toc: readonly BlogHeading[],
  meteorology = false,
): string {
  const hasH2 = toc.some((item) => item.level === 2);
  const progressClass = meteorology
    ? "scroll-progress scroll-progress--atmo"
    : "scroll-progress";

  const desktopLinks = toc
    .map((heading, idx) => {
      const nested = hasH2 && heading.level === 3 ? " toc-rail__link--nested" : "";
      const active = idx === 0 ? " toc-rail__link--active" : "";

      return `<a class="toc-rail__link${nested}${active}" href="#${escapeAttr(heading.id)}" title="${escapeAttr(heading.text)}" data-toc-link="${escapeAttr(heading.id)}"><span class="toc-rail__bar"></span><span class="toc-rail__text">${escapeHtml(heading.text)}</span></a>`;
    })
    .join("");

  const mobileLinks = toc
    .map((heading, idx) => {
      const nested =
        hasH2 && heading.level === 3 ? " mobile-toc__link--nested" : "";
      const active = idx === 0 ? " mobile-toc__link--active" : "";

      return `<a class="mobile-toc__link${nested}${active}" href="#${escapeAttr(heading.id)}" data-mobile-toc-link="${escapeAttr(heading.id)}">${escapeHtml(heading.text)}</a>`;
    })
    .join("");

  const desktopNav =
    toc.length > 0
      ? `<nav class="toc-rail__nav" data-toc-nav>${desktopLinks}</nav>`
      : "";

  const mobileSheet =
    toc.length > 0
      ? `<div id="mobile-toc-sheet" class="mobile-toc__sheet" data-mobile-toc-sheet hidden><div class="mobile-toc__head"><span>目录</span><span data-reading-pct-sheet>0%</span></div><nav aria-label="移动端目录" class="mobile-toc__list">${mobileLinks}</nav></div>`
      : "";

  const mobileTocToggle =
    toc.length > 0
      ? `<button type="button" class="mobile-toc__btn" aria-expanded="false" aria-controls="mobile-toc-sheet" aria-label="打开文章目录" data-mobile-toc-toggle>${tocListIcon(15)}<span data-reading-pct-mobile>0%</span></button><span aria-hidden="true" class="mobile-toc__sep"></span>`
      : `<span class="mobile-toc__btn" style="cursor:default" data-reading-pct-mobile>0%</span><span aria-hidden="true" class="mobile-toc__sep"></span>`;

  return `<div aria-hidden="true" class="${progressClass}" style="transform:scaleX(0)" data-scroll-progress></div>
<aside aria-label="文章目录" class="toc-rail" data-reading-rail>
  <div class="toc-rail__inner">
    ${desktopNav}
    <div class="toc-rail__foot">
      <span class="toc-rail__pct" data-reading-pct>0%</span>
      <button aria-label="回到顶部" class="toc-rail__top" type="button" data-scroll-top>${arrowUpIcon(13)}</button>
    </div>
  </div>
</aside>
<div class="mobile-toc" data-mobile-toc>
  <div class="mobile-toc__fab">
    ${mobileTocToggle}
    <button aria-label="回到顶部" class="mobile-toc__btn" type="button" data-scroll-top>${arrowUpIcon(15)}</button>
  </div>
  ${mobileSheet}
</div>`;
}
