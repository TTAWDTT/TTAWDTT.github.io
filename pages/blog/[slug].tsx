import type { GetStaticPaths, GetStaticProps } from "next";
import type { BlogPost, CommandPostItem } from "@/lib/blog";

import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";

import { ReadingRail } from "@/components/reading-rail";
import { TransitionLink } from "@/components/transition-link";
import { getBlogPost, getBlogSlugs, getCommandPosts } from "@/lib/blog";
import {
  getTransitionPostSlug,
  prefersReducedMotion,
  setTransitionPostSlug,
  subscribeTransitionSlug,
} from "@/lib/view-transition";

type PostPageProps = {
  post: BlogPost;
  commandPosts: CommandPostItem[];
  title: string;
  description: string;
};

type LightboxImage = {
  src: string;
  alt: string;
  originRect: {
    left: number;
    top: number;
    width: number;
    height: number;
  };
};

export default function PostPage({ post }: PostPageProps) {
  const contentRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const lightboxImgRef = useRef<HTMLImageElement>(null);
  const lightboxBackdropRef = useRef<HTMLButtonElement>(null);
  const lastFocusedRef = useRef<HTMLElement | null>(null);
  const closingRef = useRef(false);
  const [lightbox, setLightbox] = useState<LightboxImage | null>(null);
  const [transitionSlug, setTransitionSlug] = useState<string | null>(
    () => getTransitionPostSlug() ?? post.slug,
  );
  const renderedHtml = useMemo(() => ({ __html: post.html }), [post.html]);
  const isMeteorology = post.category.key === "meteorology";

  useEffect(() => {
    setTransitionPostSlug(post.slug);
  }, [post.slug]);

  useEffect(
    () =>
      subscribeTransitionSlug(() => {
        setTransitionSlug(getTransitionPostSlug());
      }),
    [],
  );

  useEffect(() => {
    const heading = titleRef.current;

    if (!heading) {
      return;
    }

    const dispatch = (value: string | null) => {
      window.dispatchEvent(
        new CustomEvent<string | null>("ttawdtt:header-title", {
          detail: value,
        }),
      );
    };

    dispatch(null);

    const observer = new IntersectionObserver(
      ([entry]) => {
        dispatch(entry.isIntersecting ? null : post.title);
      },
      { rootMargin: "-64px 0px 0px 0px", threshold: 0 },
    );

    observer.observe(heading);

    return () => {
      observer.disconnect();
      dispatch(null);
    };
  }, [post.slug, post.title]);

  const openLightbox = (image: HTMLImageElement) => {
    const rect = image.getBoundingClientRect();

    closingRef.current = false;
    lastFocusedRef.current = image;
    setLightbox({
      src: image.src,
      alt: image.alt || post.title,
      originRect: {
        left: rect.left,
        top: rect.top,
        width: rect.width,
        height: rect.height,
      },
    });
  };

  const closeLightbox = () => {
    if (!lightbox || closingRef.current) {
      return;
    }

    const finalize = () => {
      closingRef.current = false;
      setLightbox(null);
      lastFocusedRef.current?.focus();
    };

    const img = lightboxImgRef.current;
    const backdrop = lightboxBackdropRef.current;
    const sourceEl = lastFocusedRef.current;

    if (!img || prefersReducedMotion()) {
      finalize();

      return;
    }

    closingRef.current = true;
    const targetRect = sourceEl
      ? sourceEl.getBoundingClientRect()
      : lightbox.originRect;
    const currentRect = img.getBoundingClientRect();
    const dx =
      targetRect.left +
      targetRect.width / 2 -
      (currentRect.left + currentRect.width / 2);
    const dy =
      targetRect.top +
      targetRect.height / 2 -
      (currentRect.top + currentRect.height / 2);
    const scale = Math.min(
      targetRect.width / Math.max(1, currentRect.width),
      targetRect.height / Math.max(1, currentRect.height),
    );

    backdrop?.animate([{ opacity: 1 }, { opacity: 0 }], {
      duration: 240,
      easing: "ease-out",
      fill: "forwards",
    });

    const anim = img.animate(
      [
        { transform: "translate3d(0, 0, 0) scale(1)", opacity: 1 },
        {
          transform: `translate3d(${dx}px, ${dy}px, 0) scale(${scale})`,
          opacity: 0.72,
        },
      ],
      {
        duration: 260,
        easing: "cubic-bezier(0.32, 0.72, 0, 1)",
        fill: "forwards",
      },
    );

    anim.finished.then(finalize, finalize);
  };

  useLayoutEffect(() => {
    if (!lightbox || prefersReducedMotion()) {
      return;
    }

    const img = lightboxImgRef.current;
    const backdrop = lightboxBackdropRef.current;

    if (!img) {
      return;
    }

    const playOpen = () => {
      const finalRect = img.getBoundingClientRect();

      if (finalRect.width === 0 || finalRect.height === 0) {
        return;
      }

      const { originRect } = lightbox;
      const dx =
        originRect.left +
        originRect.width / 2 -
        (finalRect.left + finalRect.width / 2);
      const dy =
        originRect.top +
        originRect.height / 2 -
        (finalRect.top + finalRect.height / 2);
      const scale = Math.min(
        originRect.width / finalRect.width,
        originRect.height / finalRect.height,
      );

      backdrop?.animate([{ opacity: 0 }, { opacity: 1 }], {
        duration: 240,
        easing: "ease-out",
      });
      img.animate(
        [
          {
            transform: `translate3d(${dx}px, ${dy}px, 0) scale(${scale})`,
          },
          { transform: "translate3d(0, 0, 0) scale(1)" },
        ],
        {
          duration: 300,
          easing: "cubic-bezier(0.32, 0.72, 0, 1)",
        },
      );
    };

    if (img.complete && img.naturalWidth > 0) {
      playOpen();
    } else {
      img.addEventListener("load", playOpen, { once: true });
    }
  }, [lightbox]);

  useEffect(() => {
    const container = contentRef.current;

    if (!container) {
      return;
    }

    let frame = 0;
    const figures = Array.from(
      container.querySelectorAll<HTMLElement>(".blog-image"),
    );
    const images = Array.from(
      container.querySelectorAll<HTMLImageElement>("img"),
    );

    const arrangeImages = () => {
      const portraitFigures = new Set<HTMLElement>();

      figures.forEach((figure) => {
        const image = figure.querySelector("img");
        const isQuarterTurn = image?.dataset.imageRotation === "quarter-turn";
        const naturalWidth = image?.naturalWidth || 0;
        const naturalHeight = image?.naturalHeight || 0;
        const naturalRatio =
          naturalWidth > 0 ? naturalHeight / naturalWidth : 0;
        const rotatedRatio =
          isQuarterTurn && naturalHeight > 0 ? naturalWidth / naturalHeight : 0;
        const isPortrait =
          naturalWidth > 0 &&
          naturalHeight > 0 &&
          (naturalRatio > 0.85 || rotatedRatio > 0.85);

        delete figure.dataset.orientation;
        delete figure.dataset.portraitPair;

        if (isPortrait) {
          figure.dataset.orientation = "portrait";
          portraitFigures.add(figure);
        } else if (naturalWidth) {
          figure.dataset.orientation = "landscape";
        }
      });

      let run: HTMLElement[] = [];
      const flushRun = () => {
        for (let index = 0; index + 1 < run.length; index += 2) {
          run[index].dataset.portraitPair = "true";
          run[index + 1].dataset.portraitPair = "true";
        }

        run = [];
      };

      figures.forEach((figure) => {
        if (portraitFigures.has(figure)) {
          run.push(figure);

          return;
        }

        flushRun();
      });
      flushRun();
    };

    const scheduleArrange = () => {
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(arrangeImages);
    };

    const handleContainerClick = (event: MouseEvent) => {
      if (event.target instanceof HTMLImageElement) {
        openLightbox(event.target);
      }
    };

    const handleContainerKeyDown = (event: KeyboardEvent) => {
      if (
        (event.key === "Enter" || event.key === " ") &&
        event.target instanceof HTMLImageElement
      ) {
        event.preventDefault();
        openLightbox(event.target);
      }
    };

    container.addEventListener("click", handleContainerClick);
    container.addEventListener("keydown", handleContainerKeyDown);
    images.forEach((image) => {
      image.tabIndex = 0;
      image.setAttribute("role", "button");
      image.setAttribute(
        "aria-label",
        image.alt ? `放大查看图片：${image.alt}` : "放大查看图片",
      );
      if (image.complete) {
        scheduleArrange();
      }

      image.addEventListener("load", scheduleArrange);
    });
    scheduleArrange();

    const preBlocks = Array.from(
      container.querySelectorAll<HTMLPreElement>("pre"),
    );
    const copyButtons: HTMLButtonElement[] = [];

    preBlocks.forEach((pre) => {
      const code = pre.querySelector("code");

      if (!code || pre.querySelector(".code-copy-btn")) {
        return;
      }

      const button = document.createElement("button");

      button.type = "button";
      button.className = "code-copy-btn";
      button.textContent = "复制";
      button.addEventListener("click", () => {
        const showStatus = (label: string) => {
          button.textContent = label;
          window.setTimeout(() => {
            button.textContent = "复制";
          }, 1600);
        };

        if (!navigator.clipboard?.writeText) {
          showStatus("复制失败");

          return;
        }

        navigator.clipboard
          .writeText(code.textContent || "")
          .then(() => showStatus("已复制"))
          .catch(() => showStatus("复制失败"));
      });
      pre.appendChild(button);
      copyButtons.push(button);
    });

    return () => {
      window.cancelAnimationFrame(frame);
      container.removeEventListener("click", handleContainerClick);
      container.removeEventListener("keydown", handleContainerKeyDown);
      images.forEach((image) => {
        image.removeEventListener("load", scheduleArrange);
      });
      copyButtons.forEach((button) => button.remove());
    };
  }, [post.slug, post.title]);

  useEffect(() => {
    if (!lightbox) {
      return;
    }

    closeButtonRef.current?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        closeLightbox();
      } else if (event.key === "Tab") {
        event.preventDefault();
        closeButtonRef.current?.focus();
      }
    };

    window.addEventListener("keydown", onKeyDown);

    return () => window.removeEventListener("keydown", onKeyDown);
  }, [lightbox]);

  return (
    <>
      <div className="article-wrap">
        <article className="prose-shell article-body">
          <div className="article-crumb">
            <TransitionLink
              direction="back"
              href={`/blog/category/${post.category.key}`}
              transitionSlug={post.slug}
            >
              ← {post.category.label}
            </TransitionLink>
            <span aria-hidden="true">·</span>
            <time dateTime={post.dateIso}>{post.dateDisplay}</time>
            <span aria-hidden="true">·</span>
            <span>约 {post.charCount} 字</span>
            <span aria-hidden="true">·</span>
            <span>{post.readingMinutes} min</span>
            {post.source ? (
              <span className="antfu-post-row__badge">{post.source}</span>
            ) : null}
          </div>

          <h1
            ref={titleRef}
            className="blog-article__title"
            style={
              transitionSlug === post.slug
                ? ({ viewTransitionName: "post-title" } as CSSProperties)
                : undefined
            }
          >
            {post.title}
          </h1>

          {post.tags.length > 0 ? (
            <div className="article-tags">
              {post.tags.map((tag) => (
                <TransitionLink
                  key={tag}
                  className="article-tag"
                  direction="back"
                  href={`/blog?tag=${encodeURIComponent(tag)}`}
                >
                  <span aria-hidden="true" className="article-tag__hash">
                    #
                  </span>
                  {tag}
                </TransitionLink>
              ))}
            </div>
          ) : null}

          <div
            dangerouslySetInnerHTML={renderedHtml}
            ref={contentRef}
            className="blog-content"
          />

          <nav aria-label="相邻文章" className="article-pager">
            {post.prevPost ? (
              <TransitionLink
                className="article-pager__link"
                direction="tab-left"
                href={`/blog/${post.prevPost.slug}`}
              >
                <span>← 上一篇</span>
                <strong>{post.prevPost.title}</strong>
              </TransitionLink>
            ) : (
              <span />
            )}
            {post.nextPost ? (
              <TransitionLink
                className="article-pager__link article-pager__link--next"
                direction="tab-right"
                href={`/blog/${post.nextPost.slug}`}
              >
                <span>下一篇 →</span>
                <strong>{post.nextPost.title}</strong>
              </TransitionLink>
            ) : null}
          </nav>

          <div className="cd-back">
            <TransitionLink
              direction="back"
              href={`/blog/category/${post.category.key}`}
              transitionSlug={post.slug}
            >
              &gt; cd ..
            </TransitionLink>
          </div>
        </article>

        <ReadingRail meteorology={isMeteorology} toc={post.toc} />
      </div>

      {lightbox ? (
        <div
          aria-label="图片预览"
          aria-modal="true"
          className="lightbox"
          role="dialog"
        >
          <button
            ref={lightboxBackdropRef}
            aria-label="关闭预览"
            className="lightbox__backdrop"
            tabIndex={-1}
            type="button"
            onClick={closeLightbox}
          />
          <img
            ref={lightboxImgRef}
            alt={lightbox.alt}
            className="lightbox__img"
            src={lightbox.src}
          />
          <button
            ref={closeButtonRef}
            aria-label="关闭"
            className="lightbox__close"
            type="button"
            onClick={closeLightbox}
          >
            ×
          </button>
        </div>
      ) : null}
    </>
  );
}

export const getStaticPaths: GetStaticPaths = async () => {
  return {
    paths: getBlogSlugs().map((slug) => ({
      params: { slug },
    })),
    fallback: false,
  };
};

export const getStaticProps: GetStaticProps<PostPageProps> = async ({
  params,
}) => {
  const slug = String(params?.slug);
  const post = getBlogPost(slug);

  return {
    props: {
      post,
      commandPosts: getCommandPosts(),
      title: post.title,
      description: post.excerpt,
    },
  };
};
