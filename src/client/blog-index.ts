import {
  $,
  $$,
  D,
  EASE,
  W,
  anim,
  attr,
  cancelAnims,
  dur,
  on,
  rect,
  reduced,
  slidePill,
  type PillBox,
} from "./dom.ts";

const FLIP_CUTOFF = 40;
const rowAnims = new WeakMap<Element, Animation>();
let lastPill: PillBox | null = null;
let lastExit = 0;

const isEditable = (t: EventTarget | null) =>
  t instanceof HTMLElement &&
  (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));

const hasDialog = () => {
  const c = $("[data-cmd-overlay]");
  const l = $("[data-lightbox]");

  return Boolean((c && !c.hidden) || (l && !l.hidden));
};

export function mountBlogIndex(signal: AbortSignal): void {
  const root = $("[data-blog-index]");

  if (!root) return;

  const tabs = $("[data-blog-tabs]", root);
  const tabPill = $("[data-tab-pill]", root);
  const input = $<HTMLInputElement>("[data-blog-search]", root);
  const statusEl = $("[data-filter-status]", root);
  const countEl = $("[data-filter-count]", root);
  const extraTag = $<HTMLButtonElement>("[data-extra-tag-chip]", root);
  const archive = $("[data-year-archive]", root);
  const empty = $("[data-blog-empty]", root);
  const emptyMsg = $("[data-blog-empty-msg]", root);
  const clearBtns = $$<HTMLButtonElement>("[data-clear-filters]", root);
  const chips = $$<HTMLButtonElement>("[data-tag-chip]", root);
  const topTags = new Set(chips.map((c) => c.dataset.tagChip || ""));
  const groups = $$("[data-year-group]", root);
  const tabLinks = $$<HTMLAnchorElement>("[data-tab-key]", root);

  const rows = $$("[data-post-slug]", root).map((el) => {
    let tags: string[] = [];

    try {
      const p: unknown = JSON.parse(el.dataset.tags || "[]");

      if (Array.isArray(p)) tags = p.filter((x): x is string => typeof x === "string");
    } catch {}

    return {
      el,
      slug: el.dataset.postSlug || "",
      search: (el.dataset.search || "").toLowerCase(),
      tags,
      inlines: $$<HTMLButtonElement>("[data-inline-tag]", el),
    };
  });

  const allTags = new Set<string>();

  rows.forEach((r) => r.tags.forEach((t) => allTags.add(t)));

  const syncTab = (doAnim: boolean) => {
    if (!tabs || !tabPill) return;
    const prev = !lastExit || Date.now() - lastExit < 1500 ? lastPill : null;

    lastPill = slidePill(tabs, tabPill, ".antfu-tabs__link--active", prev, doAnim, true);
    lastExit = 0;
  };

  syncTab(true);
  on(W, "resize", () => syncTab(false), { passive: true, signal });
  if (D.fonts && D.fonts.status !== "loaded") {
    void D.fonts.ready.then(() => {
      if (!signal.aborted) syncTab(false);
    });
  }
  on(signal, "abort", () => {
    lastExit = Date.now();
  });

  const params = new URLSearchParams(W.location.search);
  let query = params.get("q") || "";
  const rawTag = params.get("tag");
  let activeTag: string | null = rawTag && allTags.has(rawTag) ? rawTag : null;
  let urlTimer = 0;

  if (input) input.value = query;

  const syncTabHrefs = () => {
    const q = query.trim();

    tabLinks.forEach((a) => {
      const base = (attr(a, "href") || "").split("?")[0];

      attr(a, "href", q ? `${base}?q=${encodeURIComponent(q)}` : base);
    });
  };

  const syncUrl = (now: boolean) => {
    const write = () => {
      urlTimer = 0;
      const p = new URLSearchParams();

      if (query.trim()) p.set("q", query.trim());
      if (activeTag) p.set("tag", activeTag);
      const qs = p.toString();
      const next = `${W.location.pathname}${qs ? `?${qs}` : ""}${W.location.hash}`;

      if (next !== `${W.location.pathname}${W.location.search}${W.location.hash}`) {
        history.replaceState(history.state, "", next);
      }

      syncTabHrefs();
    };

    if (urlTimer) {
      W.clearTimeout(urlTimer);
      urlTimer = 0;
    }

    if (now) write();
    else urlTimer = W.setTimeout(write, 180);
  };

  on(signal, "abort", () => {
    if (urlTimer) W.clearTimeout(urlTimer);
  });

  const apply = (doFlip: boolean) => {
    const q = query.trim().toLowerCase();
    const tokens = q ? q.split(/\s+/).filter(Boolean) : [];
    const isReduced = reduced();
    const flip = doFlip && !isReduced && rows.length <= FLIP_CUTOFF;
    const prevTops = new Map<string, number>();
    const prevGroupTops = new Map<Element, number>();
    const wasHidden = new Set<string>();
    const wasStatusHidden = Boolean(statusEl?.hidden);
    const wasEmptyHidden = Boolean(empty?.hidden);
    const vh = W.innerHeight;

    if (flip) {
      for (const g of groups) {
        const wm = $(".year-watermark", g);

        if (wm) cancelAnims(wm);
        if (!g.hidden) prevGroupTops.set(g, rect(g).top);
      }

      for (const r of rows) {
        rowAnims.get(r.el)?.cancel();
        rowAnims.delete(r.el);
        if (r.el.hidden) {
          wasHidden.add(r.slug);
        } else {
          const b = rect(r.el);

          if (b.top < vh + 120 && b.bottom > -120) prevTops.set(r.slug, b.top);
        }
      }
    }

    let matched = 0;

    for (const r of rows) {
      const show =
        (!activeTag || r.tags.includes(activeTag)) &&
        tokens.every((t) => r.search.includes(t));

      r.el.hidden = !show;
      if (show) matched += 1;
      for (const b of r.inlines) {
        b.classList.toggle("inline-tag--active", activeTag === b.dataset.inlineTag);
      }
    }

    for (const g of groups) {
      g.hidden = !$("[data-post-slug]:not([hidden])", g);
    }

    for (const c of chips) {
      const sel = activeTag === c.dataset.tagChip;

      c.classList.toggle("filter-chip--active", sel);
      attr(c, "aria-pressed", String(sel));
    }

    const filtered = Boolean(q || activeTag);

    if (statusEl) {
      statusEl.hidden = !filtered;
      if (doFlip && filtered && wasStatusHidden) {
        cancelAnims(statusEl);
        statusEl.animate(
          isReduced
            ? [{ opacity: 0 }, { opacity: 1 }]
            : [
                { opacity: 0, transform: "translate3d(0,4px,0)" },
                { opacity: 1, transform: "translate3d(0,0,0)" },
              ],
          { duration: isReduced ? 150 : 180, easing: EASE },
        );
      }
    }

    if (countEl && filtered) countEl.textContent = `匹配 ${matched} / ${rows.length} 篇`;
    if (extraTag) {
      const showExtra = Boolean(activeTag && !topTags.has(activeTag));

      extraTag.hidden = !showExtra;
      if (showExtra && activeTag) extraTag.textContent = `#${activeTag} ×`;
    }

    if (archive) archive.hidden = matched === 0;
    if (empty) {
      empty.hidden = matched > 0;
      if (doFlip && matched === 0 && wasEmptyHidden) {
        cancelAnims(empty);
        empty.animate(
          isReduced
            ? [{ opacity: 0 }, { opacity: 1 }]
            : [
                { opacity: 0, transform: "translate3d(0,8px,0)" },
                { opacity: 1, transform: "translate3d(0,0,0)" },
              ],
          { duration: isReduced ? 150 : 220, easing: EASE },
        );
      }
    }

    if (emptyMsg && !matched) {
      emptyMsg.textContent = filtered ? "没有匹配的文章。" : "这个分类暂未收录文章。";
    }

    clearBtns.forEach((b) => {
      b.hidden = !filtered;
    });

    if (flip && matched > 0 && matched <= FLIP_CUTOFF) {
      const d = dur(360);
      let movedAny = false;

      for (const g of groups) {
        if (g.hidden) continue;
        const wm = $(".year-watermark", g);

        if (!wm) continue;
        const prevTop = prevGroupTops.get(g);

        if (prevTop !== undefined) {
          const dy = prevTop - rect(g).top;

          if (Math.abs(dy) > 1 && Math.abs(dy) <= 420) {
            movedAny = true;
            anim(
              wm,
              [
                { transform: `translate3d(0,${dy.toFixed(1)}px,0)` },
                { transform: "translate3d(0,0,0)" },
              ],
              d,
            );
          }
        } else {
          wm.animate([{ opacity: 0 }, { opacity: 1 }], {
            duration: 200,
            easing: "ease-out",
          });
        }
      }

      const entering: HTMLElement[] = [];

      for (const r of rows) {
        if (r.el.hidden) continue;
        const b = rect(r.el);

        if (b.top >= vh + 120 || b.bottom <= -120) continue;

        if (wasHidden.has(r.slug)) {
          entering.push(r.el);
          continue;
        }

        const pt = prevTops.get(r.slug);

        if (pt === undefined) continue;
        const dy = pt - b.top;

        if (Math.abs(dy) > 1 && Math.abs(dy) <= 360) {
          movedAny = true;
          const a = anim(
            r.el,
            [
              { transform: `translate3d(0,${dy.toFixed(1)}px,0)` },
              { transform: "translate3d(0,0,0)" },
            ],
            d,
          );

          rowAnims.set(r.el, a);
          a.finished.catch(() => {}).finally(() => {
            if (rowAnims.get(r.el) === a) rowAnims.delete(r.el);
          });
        }
      }

      const baseDelay = movedAny ? Math.round(d * 0.42) : 0;

      entering.slice(0, 8).forEach((el, i) => {
        const a = el.animate(
          [
            { opacity: 0, transform: "translate3d(0,8px,0)" },
            { opacity: 1, transform: "translate3d(0,0,0)" },
          ],
          {
            duration: 180,
            delay: baseDelay + i * 20,
            easing: EASE,
            fill: "backwards",
          },
        );

        rowAnims.set(el, a);
        a.finished.catch(() => {}).finally(() => {
          if (rowAnims.get(el) === a) rowAnims.delete(el);
        });
      });
    }
  };

  const setTag = (tag: string | null) => {
    activeTag = activeTag === tag ? null : tag;
    apply(true);
    syncUrl(true);
  };

  const clearAll = () => {
    if (!query && !activeTag) return;
    query = "";
    activeTag = null;
    if (input) input.value = "";
    apply(true);
    syncUrl(true);
  };

  if (input) {
    on(
      input,
      "input",
      () => {
        query = input.value;
        apply(true);
        syncUrl(false);
      },
      { signal },
    );
    on(
      input,
      "keydown",
      (e) => {
        if ((e as KeyboardEvent).key !== "Escape") return;
        e.preventDefault();
        e.stopPropagation();
        if (query) {
          query = input.value = "";
          apply(true);
          syncUrl(true);
        } else if (activeTag) {
          setTag(null);
        } else {
          input.blur();
        }
      },
      { signal },
    );
  }

  on(
    root,
    "click",
    (e) => {
      const t = e.target instanceof Element ? e.target : null;
      const chip = t?.closest<HTMLElement>("[data-tag-chip],[data-inline-tag]");

      if (chip) {
        setTag(chip.dataset.tagChip || chip.dataset.inlineTag || null);
      } else if (t?.closest("[data-extra-tag-chip]")) {
        setTag(null);
      } else if (t?.closest("[data-clear-filters]")) {
        clearAll();
      }
    },
    { signal },
  );

  on(
    W,
    "keydown",
    (e) => {
      const ev = e as KeyboardEvent;

      if (hasDialog() || isEditable(ev.target)) return;
      if (ev.key === "/" && !ev.metaKey && !ev.ctrlKey && !ev.altKey) {
        ev.preventDefault();
        input?.focus();
        input?.select();
      } else if (ev.key === "Escape" && (query || activeTag)) {
        ev.preventDefault();
        clearAll();
      }
    },
    { signal },
  );

  apply(false);
  if (rawTag && !activeTag) syncUrl(true);
  else syncTabHrefs();
}
