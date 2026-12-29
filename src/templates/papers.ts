import { papers, type PaperEntry } from "../../data/papers.ts";
import { escapeAttr, escapeHtml } from "./escape.ts";

function formatCitation(paper: PaperEntry): string {
  return `${paper.authors.join(", ")} (${paper.year}). "${paper.title}." ${paper.venue}. ${paper.href}`;
}

export function renderPapersMain(): string {
  const cards = papers
    .map((paper) => {
      const authorsHtml = paper.authors
        .map((author, index) => {
          const sep = index > 0 ? ", " : "";
          const isSelf = author.startsWith("Zhen Luo");
          const body = isSelf
            ? `<strong class="author-self">${escapeHtml(author)}</strong>`
            : escapeHtml(author);

          return `${sep}${body}`;
        })
        .join("");

      const noteLink =
        paper.noteHref && paper.noteLabel
          ? `<a href="${escapeAttr(paper.noteHref)}" data-vt-dir="forward">${escapeHtml(paper.noteLabel)} <span aria-hidden="true" class="link-arrow-e">→</span></a>`
          : "";

      const citation = formatCitation(paper);

      return `<article class="spotlight-card" data-spotlight-card>
  <div class="spotlight-card__eyebrow">
    <span class="venue-pill">${escapeHtml(paper.venue)}</span>
    <span class="paper-year">${escapeHtml(paper.year)}</span>
  </div>
  <h2 class="spotlight-card__title">
    <a href="${escapeAttr(paper.href)}" rel="noopener noreferrer" target="_blank">${escapeHtml(paper.title)}</a>
  </h2>
  <p class="spotlight-card__authors">${authorsHtml}</p>
  <p class="spotlight-card__desc">${escapeHtml(paper.summary)}</p>
  <div class="spotlight-card__links">
    <a href="${escapeAttr(paper.href)}" rel="noopener noreferrer" target="_blank">${escapeHtml(paper.linkLabel)} <span aria-hidden="true" class="link-arrow-ne">↗</span></a>
    ${noteLink}
    <button aria-label="复制论文引用" class="cite-copy-btn" type="button" data-copy-text="${escapeAttr(citation)}" data-copy-label="复制引用">复制引用</button>
  </div>
</article>`;
    })
    .join("");

  return `<section class="prose-shell papers-wrap slide-enter-content">
  <header class="section-intro">
    <h1 class="page-h1">Papers</h1>
    <p class="page-sub">${papers.length} 篇论文与预印本 · AI4Science / Agent / Graph</p>
  </header>

  <div class="watermark-section">
    <div aria-hidden="true" class="section-watermark">Publications</div>
    <div class="spotlight-stack">${cards}</div>
  </div>
</section>`;
}
