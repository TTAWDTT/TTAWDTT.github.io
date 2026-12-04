import type { GetStaticProps } from "next";
import type { MouseEvent } from "react";
import type { CommandPostItem } from "@/lib/blog";

import { TransitionLink } from "@/components/transition-link";
import { papers } from "@/data/papers";
import { getCommandPosts } from "@/lib/blog";

type PapersPageProps = {
  commandPosts: CommandPostItem[];
  title: string;
};

const spotlightFrames = new WeakMap<HTMLElement, number>();
const spotlightRects = new WeakMap<HTMLElement, DOMRect>();

function handleSpotlightEnter(event: MouseEvent<HTMLElement>) {
  spotlightRects.set(
    event.currentTarget,
    event.currentTarget.getBoundingClientRect(),
  );
}

function handleSpotlightLeave(event: MouseEvent<HTMLElement>) {
  const card = event.currentTarget;
  const frame = spotlightFrames.get(card);

  if (frame !== undefined) {
    window.cancelAnimationFrame(frame);
    spotlightFrames.delete(card);
  }

  spotlightRects.delete(card);
}

function handleSpotlightMove(event: MouseEvent<HTMLElement>) {
  const card = event.currentTarget;
  const rect = spotlightRects.get(card) ?? card.getBoundingClientRect();

  spotlightRects.set(card, rect);
  const x = event.clientX - rect.left;
  const y = event.clientY - rect.top;

  if (spotlightFrames.has(card)) {
    return;
  }

  const frame = window.requestAnimationFrame(() => {
    spotlightFrames.delete(card);
    card.style.setProperty("--mx", `${x}px`);
    card.style.setProperty("--my", `${y}px`);
  });

  spotlightFrames.set(card, frame);
}

export default function PapersPage() {
  return (
    <section className="prose-shell papers-wrap slide-enter-content">
      <header className="section-intro">
        <h1 className="page-h1">Papers</h1>
      </header>

      <div className="watermark-section">
        <div aria-hidden="true" className="section-watermark">
          Publications
        </div>
        <div className="spotlight-stack">
          {papers.map((paper) => (
            <article
              key={paper.id}
              className="spotlight-card"
              onMouseEnter={handleSpotlightEnter}
              onMouseLeave={handleSpotlightLeave}
              onMouseMove={handleSpotlightMove}
            >
              <div className="spotlight-card__eyebrow">
                <span className="venue-pill">{paper.venue}</span>
                <span className="paper-year">{paper.year}</span>
              </div>
              <h2 className="spotlight-card__title">
                <a href={paper.href} rel="noopener noreferrer" target="_blank">
                  {paper.title}
                </a>
              </h2>
              <p className="spotlight-card__authors">
                {paper.authors.map((author, index) => {
                  const isSelf = author.startsWith("Zhen Luo");

                  return (
                    <span key={`${paper.id}-${author}`}>
                      {index > 0 ? ", " : ""}
                      {isSelf ? (
                        <strong className="author-self">{author}</strong>
                      ) : (
                        author
                      )}
                    </span>
                  );
                })}
              </p>
              <p className="spotlight-card__desc">{paper.summary}</p>
              <div className="spotlight-card__links">
                <a href={paper.href} rel="noopener noreferrer" target="_blank">
                  {paper.linkLabel} ↗
                </a>
                {paper.noteHref && paper.noteLabel ? (
                  <TransitionLink direction="forward" href={paper.noteHref}>
                    {paper.noteLabel} →
                  </TransitionLink>
                ) : null}
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

export const getStaticProps: GetStaticProps<PapersPageProps> = async () => ({
  props: {
    commandPosts: getCommandPosts(),
    title: "Papers",
  },
});
