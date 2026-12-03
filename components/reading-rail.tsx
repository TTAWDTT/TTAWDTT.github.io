import type { BlogHeading } from "@/lib/blog";

import { useEffect, useState } from "react";
import clsx from "clsx";

import { ArrowUpIcon } from "@/components/icons";

type ReadingRailProps = {
  toc: BlogHeading[];
  meteorology?: boolean;
};

export function ReadingRail({ toc, meteorology = false }: ReadingRailProps) {
  const [activeId, setActiveId] = useState(toc[0]?.id ?? "");
  const [progress, setProgress] = useState(0);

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
    const updateProgress = () => {
      const target = document.querySelector<HTMLElement>("article");
      const docHeight = target
        ? target.offsetTop + target.offsetHeight - window.innerHeight
        : document.documentElement.scrollHeight - window.innerHeight;

      if (docHeight <= 0) {
        setProgress(100);

        return;
      }

      const ratio = Math.min(1, Math.max(0, window.scrollY / docHeight));

      setProgress(Math.round(ratio * 100));
    };

    updateProgress();
    window.addEventListener("scroll", updateProgress, { passive: true });
    window.addEventListener("resize", updateProgress);

    return () => {
      window.removeEventListener("scroll", updateProgress);
      window.removeEventListener("resize", updateProgress);
    };
  }, []);

  return (
    <>
      <div
        aria-hidden="true"
        className={clsx(
          "scroll-progress",
          meteorology && "scroll-progress--atmo",
        )}
        style={{ transform: `scaleX(${progress / 100})` }}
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
            <span className="toc-rail__pct">{progress}%</span>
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
