import {
  $,
  $$,
  D,
  EASE,
  R,
  W,
  anim,
  attr,
  caf,
  cancelAnims,
  dur,
  on,
  raf,
  rect,
  reduced,
} from "./dom.ts";
import { setCollapsedHeaderProgress } from "./navbar.ts";

type HeadingNode = {
  id: string;
  top: number;
  dLink: HTMLAnchorElement;
  dTop: number;
  dH: number;
  mLink: HTMLAnchorElement | null;
};

export function mountReadingRail(signal: AbortSignal): void {
  const bar = $("[data-scroll-progress]");
  const rail = $("[data-reading-rail]");
  const mob = $("[data-mobile-toc]");

  if (!bar && !rail && !mob) return;

  const content = $(".blog-content") ?? $("article");
  const articleTitle = $("[data-article-title]");
  const articleTitleText = articleTitle?.textContent?.trim() || "";
  const tocNav = rail ? $("[data-toc-nav]", rail) : null;
  const pctDesktop = $("[data-reading-pct]");
  const pctMobile = $("[data-reading-pct-mobile]");
  const pctSheet = $("[data-reading-pct-sheet]");
  const mobToggle = mob ? $<HTMLButtonElement>("[data-mobile-toc-toggle]", mob) : null;
  const mobFab = mob ? $(".mobile-toc__fab", mob) : null;
  const mobSheet = mob ? $("[data-mobile-toc-sheet]", mob) : null;

  let contentTop = 0;
  let scrollSpan = 1;
  let docMax = 0;
  let titleStart = 0;
  let titleSpan = 1;
  let lastTitleP = -1;
  let vw = W.innerWidth;
  let navH = 0;
  let navOver = false;
  let navScrollTop = 0;
  let headings: HeadingNode[] = [];

  let activeId = "";
  let lastPct = -1;
  let lastRatio = -1;
  let fabVis = false;
  let sheetOpen = false;
  let sheetClosing = false;
  let sheetEpoch = 0;
  let pFrame = 0;
  let mFrame = 0;
  let pctTimer = 0;

  const flushPct = () => {
    pctTimer = 0;
    const s = `${lastPct}%`;

    if (vw > 1180) {
      if (pctDesktop) pctDesktop.textContent = s;
    } else {
      if (pctMobile) pctMobile.textContent = s;
      if (pctSheet && mobSheet && !mobSheet.hidden) pctSheet.textContent = s;
    }
  };

  const sheetOriginTf = () => {
    if (!mobSheet || !mobFab) return "translate3d(0,12px,0) scale(0.72,0.4)";
    const fr = rect(mobFab);
    const sr = rect(mobSheet);

    if (!fr.width || !sr.width || !sr.height) {
      return "translate3d(0,12px,0) scale(0.72,0.4)";
    }

    const sx = Math.max(0.32, Math.min(0.78, fr.width / sr.width));
    const sy = Math.max(0.16, Math.min(0.48, fr.height / sr.height));

    return `translate3d(0,10px,0) scale(${sx.toFixed(3)},${sy.toFixed(3)})`;
  };

  const setSheet = (open: boolean, moveFocus = false, immediate = false) => {
    if (!mobSheet || !mobToggle) return;
    if (open) {
      if (sheetOpen && !sheetClosing) return;
      const interrupting = sheetClosing;
      const cs = interrupting ? getComputedStyle(mobSheet) : null;
      const curTf =
        cs && cs.transform && cs.transform !== "none" ? cs.transform : null;
      const curOp = cs ? Number(cs.opacity) || 0 : 0;

      sheetEpoch += 1;
      sheetClosing = false;
      sheetOpen = true;
      cancelAnims(mobSheet);
      mobSheet.hidden = false;
      attr(mobToggle, "aria-expanded", "true");
      if (pctSheet && lastPct >= 0) pctSheet.textContent = `${lastPct}%`;

      if (moveFocus) {
        const firstTarget =
          $<HTMLElement>(".mobile-toc__link--active", mobSheet) ??
          $<HTMLElement>("[data-mobile-toc-link]", mobSheet);

        firstTarget?.focus();
      }

      if (immediate) return;
      const d = dur(380);

      if (reduced()) {
        mobSheet.animate([{ opacity: curOp }, { opacity: 1 }], {
          duration: 150,
          easing: "ease-out",
        });

        return;
      }

      const fromTf = curTf ?? sheetOriginTf();

      anim(
        mobSheet,
        [
          { opacity: interrupting ? curOp : 0, transform: fromTf },
          { opacity: 1, transform: "translate3d(0,0,0) scale(1)" },
        ],
        d,
      );

      if (!interrupting) {
        const links = $$("[data-mobile-toc-link]", mobSheet).slice(0, 10);
        const baseDelay = Math.round(d * 0.45);

        links.forEach((lnk, i) => {
          lnk.animate(
            [
              { opacity: 0, transform: "translate3d(0,6px,0)" },
              { opacity: 1, transform: "translate3d(0,0,0)" },
            ],
            {
              duration: 160,
              delay: baseDelay + i * 25,
              easing: EASE,
              fill: "backwards",
            },
          );
        });
      }

      return;
    }

    if (!sheetOpen && !sheetClosing) return;
    const myEpoch = ++sheetEpoch;
    const shouldRefocus = moveFocus && mobSheet.contains(D.activeElement);

    sheetOpen = false;
    attr(mobToggle, "aria-expanded", "false");

    let done = false;
    let guardTimer = 0;

    const finish = () => {
      if (done || myEpoch !== sheetEpoch) return;
      done = true;
      if (guardTimer) W.clearTimeout(guardTimer);
      sheetClosing = false;
      mobSheet.hidden = true;
      cancelAnims(mobSheet);
      if (shouldRefocus) mobToggle.focus();
    };

    if (immediate) {
      cancelAnims(mobSheet);
      finish();

      return;
    }

    const cs = getComputedStyle(mobSheet);
    const curTf =
      cs.transform && cs.transform !== "none"
        ? cs.transform
        : "translate3d(0,0,0) scale(1)";
    const curOp = Number(cs.opacity) || 1;

    cancelAnims(mobSheet);
    sheetClosing = true;

    const d = dur(300);

    if (reduced()) {
      const a = mobSheet.animate([{ opacity: curOp }, { opacity: 0 }], {
        duration: 150,
        easing: "ease-out",
        fill: "forwards",
      });

      guardTimer = W.setTimeout(finish, 260);
      a.finished.then(finish, finish);

      return;
    }

    const a = anim(
      mobSheet,
      [
        { opacity: curOp, transform: curTf },
        { opacity: 0, transform: sheetOriginTf() },
      ],
      d,
      { fill: "forwards" },
    );

    guardTimer = W.setTimeout(finish, d + 120);
    a.finished.then(finish, finish);
  };

  const measure = () => {
    mFrame = 0;
    const sy = W.scrollY;
    const vh = W.innerHeight;

    vw = W.innerWidth;
    docMax = Math.max(0, R.scrollHeight - vh);

    if (content) {
      contentTop = Math.max(0, rect(content).top + sy - 88);
      scrollSpan = Math.max(1, content.offsetHeight - vh + 160);
    } else {
      contentTop = 0;
      scrollSpan = Math.max(1, docMax);
    }

    if (articleTitle && articleTitleText) {
      const tr = rect(articleTitle);

      titleStart = Math.max(0, tr.top + sy - 76);
      titleSpan = Math.max(48, tr.height + 24);
    }

    const mMap = new Map<string, HTMLAnchorElement>();

    $$<HTMLAnchorElement>("[data-mobile-toc-link]").forEach((a) => {
      if (a.dataset.mobileTocLink) mMap.set(a.dataset.mobileTocLink, a);
    });

    headings = [];
    $$<HTMLAnchorElement>("[data-toc-link]").forEach((a) => {
      const id = a.dataset.tocLink;
      const el = id ? D.getElementById(id) : null;

      if (!id || !el) return;
      headings.push({
        id,
        top: rect(el).top + sy,
        dLink: a,
        dTop: a.offsetTop,
        dH: a.offsetHeight,
        mLink: mMap.get(id) ?? null,
      });
    });

    if (tocNav) {
      navH = tocNav.clientHeight;
      navOver = tocNav.scrollHeight > navH + 2;
      navScrollTop = tocNav.scrollTop;
    }
  };

  const paint = () => {
    pFrame = 0;
    const y = W.scrollY;
    const ratio =
      scrollSpan <= 1 ? 1 : Math.min(1, Math.max(0, (y - contentTop) / scrollSpan));

    if (bar && Math.abs(ratio - lastRatio) > 0.0005) {
      lastRatio = ratio;
      bar.style.transform = `scaleX(${ratio})`;
    }

    if (articleTitle && articleTitleText) {
      const tp = Math.min(1, Math.max(0, (y - titleStart) / titleSpan));

      if (Math.abs(tp - lastTitleP) > 0.008) {
        lastTitleP = tp;
        setCollapsedHeaderProgress(articleTitleText, tp);
      }
    }

    const pct = Math.round(ratio * 100);

    if (pct !== lastPct) {
      lastPct = pct;
      // Debounce text readout slightly while actively scrolling so rapid wheel/drag
      // stays 100% compositor-only (zero LayoutCount spikes), snapping cleanly at rest.
      if (pctTimer) W.clearTimeout(pctTimer);
      pctTimer = W.setTimeout(flushPct, 80);
    }

    const showFab = vw <= 1180 && y > 320;

    if (mob && showFab !== fabVis) {
      fabVis = showFab;
      mob.classList.toggle("mobile-toc--visible", showFab);
      if (!showFab) setSheet(false);
    }

    if (headings.length) {
      let next = headings[0].id;

      if (docMax > 0 && y >= docMax - 12) {
        next = headings[headings.length - 1].id;
      } else {
        const line = y + 116;

        for (const h of headings) {
          if (h.top <= line) next = h.id;
          else break;
        }
      }

      if (next !== activeId) {
        activeId = next;
        for (const h of headings) {
          const hit = h.id === next;

          h.dLink.classList.toggle("toc-rail__link--active", hit);
          h.mLink?.classList.toggle("mobile-toc__link--active", hit);
          if (hit && tocNav && navOver && vw > 1180) {
            if (h.dTop < navScrollTop) {
              navScrollTop = h.dTop;
              tocNav.scrollTop = navScrollTop;
            } else if (h.dTop + h.dH > navScrollTop + navH) {
              navScrollTop = h.dTop + h.dH - navH;
              tocNav.scrollTop = navScrollTop;
            }
          }
        }
      }
    }
  };

  const schedulePaint = () => {
    if (!pFrame) pFrame = raf(paint);
  };
  const scheduleMeasure = () => {
    if (!mFrame) {
      mFrame = raf(() => {
        measure();
        paint();
      });
    }
  };

  $$("[data-scroll-top]").forEach((btn) =>
    on(
      btn,
      "click",
      () => {
        setSheet(false);
        W.scrollTo({ top: 0, behavior: reduced() ? "auto" : "smooth" });
      },
      { signal },
    ),
  );

  if (mobToggle && mobSheet) {
    on(mobToggle, "click", () => setSheet(!sheetOpen, true), { signal });
    on(
      mobSheet,
      "click",
      (e) => {
        if (e.target instanceof Element && e.target.closest("[data-mobile-toc-link]")) {
          setSheet(false, false);
        }
      },
      { signal },
    );
    on(
      D,
      "pointerdown",
      (e) => {
        if (
          sheetOpen &&
          mob &&
          !(e.target instanceof Element && mob.contains(e.target))
        ) {
          setSheet(false, false);
        }
      },
      { signal },
    );
    on(
      D,
      "keydown",
      (e) => {
        const ev = e as KeyboardEvent;

        if (!sheetOpen) return;
        if (ev.key === "Escape") {
          setSheet(false, true);
          mobToggle.focus();
        } else if (ev.key === "Tab") {
          const focusables = $$<HTMLElement>("[data-mobile-toc-link]", mobSheet);

          if (!focusables.length) return;
          const first = focusables[0];
          const last = focusables[focusables.length - 1];

          if (ev.shiftKey && D.activeElement === first) {
            ev.preventDefault();
            last.focus();
          } else if (!ev.shiftKey && D.activeElement === last) {
            ev.preventDefault();
            first.focus();
          }
        }
      },
      { signal },
    );
  }

  measure();
  paint();
  on(W, "scroll", schedulePaint, { passive: true, signal });
  on(W, "resize", scheduleMeasure, { passive: true, signal });
  void D.fonts?.ready.then(() => {
    if (!signal.aborted) scheduleMeasure();
  });

  const ro =
    content && typeof ResizeObserver !== "undefined"
      ? new ResizeObserver(scheduleMeasure)
      : null;

  if (content && ro) ro.observe(content);

  on(signal, "abort", () => {
    if (pFrame) caf(pFrame);
    if (mFrame) caf(mFrame);
    if (pctTimer) W.clearTimeout(pctTimer);
    ro?.disconnect();
    if (articleTitleText) setCollapsedHeaderProgress(null, 0);
  });
}
