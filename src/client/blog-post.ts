import { bindCopy } from "./clipboard.ts";
import { $, $$, D, attr, on } from "./dom.ts";
import { setCollapsedHeaderTitle } from "./navbar.ts";
import { mountReadingRail } from "./reading-rail.ts";

let lbPromise: Promise<typeof import("./lightbox.ts")> | null = null;
const loadLightbox = () => {
  if (!lbPromise) {
    lbPromise = import("./lightbox.ts").then((m) => {
      m.initLightbox();

      return m;
    });
  }

  return lbPromise;
};

export function mountBlogPost(signal: AbortSignal): void {
  mountReadingRail(signal);

  const titleEl = $("[data-article-title]");
  const titleText = titleEl?.textContent?.trim() || "";

  setCollapsedHeaderTitle(null);
  if (titleEl && titleText) {
    const io = new IntersectionObserver(
      ([entry]) => {
        if (!signal.aborted) {
          setCollapsedHeaderTitle(entry.isIntersecting ? null : titleText);
        }
      },
      { rootMargin: "-64px 0px 0px 0px" },
    );

    io.observe(titleEl);
    on(signal, "abort", () => {
      io.disconnect();
      setCollapsedHeaderTitle(null);
    });
  }

  const content = $(".blog-content");

  if (!content) return;

  const imgs = $$<HTMLImageElement>("img", content);

  if (imgs.length) {
    const warmLb = () => {
      if (!signal.aborted) void loadLightbox();
    };

    if (typeof window.requestIdleCallback === "function") {
      window.requestIdleCallback(warmLb, { timeout: 500 });
    } else {
      window.setTimeout(warmLb, 120);
    }
  }

  imgs.forEach((img, i) => {
    img.tabIndex = 0;
    attr(img, "role", "button");
    attr(img, "aria-label", img.alt ? `放大查看图片：${img.alt}` : "放大查看图片");

    if (!img.hasAttribute("width") || !img.hasAttribute("height")) {
      const check = () => {
        if (img.naturalWidth && img.naturalHeight / img.naturalWidth > 0.85) {
          img.dataset.portrait = "true";
        }
      };

      if (img.complete) check();
      else on(img, "load", check, { once: true, signal });
    }

    const open = () => void loadLightbox().then((m) => m.openLightbox(imgs, i));

    on(img, "pointerover", () => void loadLightbox(), { once: true, passive: true, signal });
    on(img, "click", open, { signal });
    on(
      img,
      "keydown",
      (e) => {
        const k = (e as KeyboardEvent).key;

        if (k === "Enter" || k === " ") {
          e.preventDefault();
          open();
        }
      },
      { signal },
    );
  });

  $$<HTMLPreElement>("pre", content).forEach((pre) => {
    const code = $("code", pre);

    if (!code || $(".code-toolbar", pre)) return;
    const rawLang = code.className.match(/language-([^\s]+)/)?.[1] || "";
    const bar = D.createElement("div");

    bar.className = "code-toolbar";
    const lang = D.createElement("span");

    lang.className = "code-lang";
    lang.textContent = rawLang && rawLang !== "text" ? rawLang : "code";

    const btn = D.createElement("button");

    btn.type = "button";
    btn.className = "code-copy-btn";
    btn.textContent = "复制";
    bindCopy(btn, () => code.textContent || "", "code-copy-btn--copied", signal, "复制");
    bar.append(lang, btn);
    pre.classList.add("has-code-toolbar");
    pre.prepend(bar);
  });
}
