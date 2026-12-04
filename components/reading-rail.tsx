import type { BlogHeading } from "@/lib/blog";

import { useEffect, useRef, useState } from "react";
import clsx from "clsx";

import { ArrowUpIcon } from "@/components/icons";

type ReadingRailProps = {
  toc: BlogHeading[];
  meteorology?: boolean;
};

export function ReadingRail({ toc, meteorology = false }: ReadingRailProps) {
  const [activeId, setActiveId] = useState(toc[0]?.id ?? "");
  const barRef = useRef<HTMLDivElement>(null);
  const pctRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    setActiveId(toc[0]?.id ?? "");

    if (toc.length === 0) {
      return;
    }

    const headings = toc
      .map((item) => document.getElementById(item.id))
      .filter((element): element is HTMLElement => Boolean(element));

    if (headings.length === 0) {
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)
          .at(0);

        if (visible?.target.id) {
          setActiveId(visible.target.id);
        }
      },
      { rootMargin: "-14% 0px -74% 0px", threshold: 0 },
    );

    headings.forEach((heading) => observer.observe(heading));

    return () => observer.disconnect();
  }, [toc]);

  useEffect(() => {
    let maxScroll = 0;
    let frameId = 0;
    const article = document.querySelector<HTMLElement>("article");

    const measure = () => {
      maxScroll = article
        ? article.offsetTop + article.offsetHeight - window.innerHeight
        : document.documentElement.scrollHeight - window.innerHeight;
    };

    const paint = () => {
      frameId = 0;
      const ratio =
        maxScroll <= 0
          ? 1
          : Math.min(1, Math.max(0, window.scrollY / maxScroll));

      if (barRef.current) {
        barRef.current.style.transform = `scaleX(${ratio})`;
      }

      if (pctRef.current) {
        pctRef.current.textContent = `${Math.round(ratio * 100)}%`;
      }
    };

    const onScroll = () => {
      if (frameId === 0) {
        frameId = window.requestAnimationFrame(paint);
      }
    };

    const onResize = () => {
      measure();
      onScroll();
    };

    measure();
    paint();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onResize, { passive: true });

    const resizeObserver =
      article && typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(onResize)
        : null;

    if (article && resizeObserver) {
      resizeObserver.observe(article);
    }

    return () => {
      if (frameId !== 0) {
        window.cancelAnimationFrame(frameId);
      }
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onResize);
      resizeObserver?.disconnect();
    };
  }, []);

  return (
    <>
      <div
        ref={barRef}
        aria-hidden="true"
        className={clsx(
          "scroll-progress",
          meteorology && "scroll-progress--atmo",
        )}
        style={{ transform: "scaleX(0)" }}
      />

      <aside aria-label="文章目录" className="toc-rail">
        <div className="toc-rail__inner">
          {toc.length > 0 ? (
            <nav className="toc-rail__nav">
              {toc.map((heading) => {
                const isActive = heading.id === activeId;

                return (
                  <a
                    key={heading.id}
                    className={clsx(
                      "toc-rail__link",
                      heading.level === 3 && "toc-rail__link--nested",
                      isActive && "toc-rail__link--active",
                    )}
                    href={`#${heading.id}`}
                    title={heading.text}
                  >
                    <span className="toc-rail__bar" />
                    <span className="toc-rail__text">{heading.text}</span>
                  </a>
                );
              })}
            </nav>
          ) : null}

          <div className="toc-rail__foot">
            <span ref={pctRef} className="toc-rail__pct">
              0%
            </span>
            <button
              aria-label="回到顶部"
              className="toc-rail__top"
              type="button"
              onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
            >
              <ArrowUpIcon size={13} />
            </button>
          </div>
        </div>
      </aside>
    </>
  );
}
