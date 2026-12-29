import { $, $$, CATS, D, W, anim, attr, closeAnyLightbox, on, rect, reduced } from "./dom.ts";
import { getTheme, toggleTheme } from "./theme.ts";
import type { NavDirection } from "./transition.ts";

type IndexPost = {
  slug: string;
  title: string;
  categoryKey: string;
  categoryLabel: string;
  dateDisplay: string;
  tags: string[];
};

type Entry = {
  id: string;
  group: number;
  label: string;
  hint: string;
  kw: string;
  run: () => void;
};

type NavFn = (href: string, opts?: { direction?: NavDirection; postSlug?: string }) => void;

const GROUPS = ["页面", "分类", "实验", "文章", "操作"] as const;
const PAGES: ReadonlyArray<[string, string, string, string]> = [
  ["home", "Home", "/", "index 主页 首页"],
  ["about", "About", "/about", "about 自述"],
  ["blogs", "Blogs", "/blog", "blog 文章"],
  ["papers", "Papers", "/papers", "papers 论文"],
];
const EXPS: ReadonlyArray<[string, string, string, string, string]> = [
  ["gaybench", "GayBench · LLM Gay Index 排行榜", "/gaybench/", "交互评测 ↗", "gaybench leaderboard llm benchmark survey"],
  ["cv", "会议室 3DGS · 室内光场漫游", "/cv/", "WebGL 2 ↗", "cv 3dgs gaussian splatting room"],
  ["ocean", "Ocean Solver · 海洋模式集群看板", "/ocean_solver/", "监控看板 ↗", "ocean solver amoc cluster"],
];

let postsCache: IndexPost[] | null = null;
let loadReq: Promise<IndexPost[]> | null = null;

function loadIndex(): Promise<IndexPost[]> {
  if (postsCache) return Promise.resolve(postsCache);
  if (!loadReq) {
    loadReq = fetch("/search-index.json")
      .then((r) => (r.ok ? r.json() : []))
      .then((d: unknown) => {
        postsCache = Array.isArray(d)
          ? d.filter(
              (x): x is IndexPost =>
                Boolean(x) &&
                typeof x === "object" &&
                typeof (x as Record<string, unknown>).slug === "string" &&
                typeof (x as Record<string, unknown>).title === "string",
            )
          : [];

        return postsCache;
      })
      .catch(() => {
        loadReq = null;

        return [];
      });
  }

  return loadReq;
}

function scoreTok(s: string, t: string): number {
  const i = s.indexOf(t);

  if (i === 0) return 100;
  if (i > 0) return /[\s/·\-_:]/.test(s[i - 1]) ? 60 : 40;
  let ti = 0;
  let first = -1;
  let last = -1;

  for (let k = 0; k < s.length && ti < t.length; k += 1) {
    if (s[k] === t[ti]) {
      if (first < 0) first = k;
      last = k;
      ti += 1;
    }
  }

  return ti < t.length ? -1 : 20 - Math.min(18, Math.max(0, last - first + 1 - t.length));
}

function scoreEntry(e: Entry, toks: string[]): number {
  const l = e.label.toLowerCase();
  const m = `${GROUPS[e.group]} ${e.hint} ${e.kw}`.toLowerCase();
  let sum = 0;

  for (const t of toks) {
    const ls = scoreTok(l, t);
    const ms = scoreTok(m, t);

    if (ls < 0 && ms < 0) return -1;
    sum += ls >= 0 ? ls : Math.max(5, (ms * 0.4 | 0) + 10);
  }

  return sum;
}

function fillLabel(el: HTMLElement, text: string, toks: string[]): void {
  if (!toks.length) {
    el.textContent = text;

    return;
  }

  const low = text.toLowerCase();
  const ranges: Array<[number, number]> = [];

  for (const t of toks) {
    for (let pos = 0; t.length; ) {
      const i = low.indexOf(t, pos);

      if (i < 0) break;
      ranges.push([i, i + t.length]);
      pos = i + t.length;
    }
  }

  if (!ranges.length) {
    el.textContent = text;

    return;
  }

  ranges.sort((a, b) => a[0] - b[0]);
  let cur = 0;

  for (const [s, e] of ranges) {
    if (e <= cur) continue;
    const start = Math.max(s, cur);

    if (start > cur) el.append(text.slice(cur, start));
    const mk = D.createElement("mark");

    mk.className = "cmd-mark";
    mk.textContent = text.slice(start, e);
    el.append(mk);
    cur = e;
  }

  if (cur < text.length) el.append(text.slice(cur));
}

export type PaletteApi = {
  open: (origin?: DOMRect | null) => void;
  toggle: (origin?: DOMRect | null) => void;
};

let paletteApi: PaletteApi | null = null;

export function initCommandPalette(navigate: NavFn): PaletteApi | null {
  if (paletteApi) return paletteApi;
  const overlay = $("[data-cmd-overlay]");
  const dialog = $("[data-cmd-dialog]");
  const input = $<HTMLInputElement>("[data-cmd-input]");
  const list = $("[data-cmd-list]");
  const countEl = $("[data-cmd-count]");

  if (!overlay || !dialog || !input || !list) return null;

  let open = false;
  let active = 0;
  let shown: Entry[] = [];
  let btns: HTMLButtonElement[] = [];
  let restore: HTMLElement | null = null;

  const close = (refocus = true) => {
    if (!open) return;
    open = false;
    overlay.hidden = true;
    attr(input, "aria-expanded", "false");
    attr(input, "aria-activedescendant", null);
    if (refocus && restore && D.contains(restore)) restore.focus();
  };

  const setActive = (i: number, scroll: boolean) => {
    if (!btns.length) {
      active = 0;
      attr(input, "aria-activedescendant", null);

      return;
    }

    active = ((i % btns.length) + btns.length) % btns.length;
    btns.forEach((b, k) => {
      const hit = k === active;

      b.classList.toggle("cmd-item--active", hit);
      attr(b, "aria-selected", String(hit));
    });
    attr(input, "aria-activedescendant", btns[active].id);
    if (scroll) btns[active].scrollIntoView({ block: "nearest" });
  };

  const runEntry = (e: Entry) => {
    if (e.id === "cmd-act-theme") {
      e.run();

      return;
    }

    close(false);
    e.run();
  };

  const render = () => {
    const posts = postsCache ?? [];
    const counts = new Map<string, number>();

    for (const p of posts) {
      counts.set(p.categoryKey, (counts.get(p.categoryKey) || 0) + 1);
    }

    const entries: Entry[] = [
      ...PAGES.map(([k, label, href, kw]) => ({
        id: `cmd-nav-${k}`,
        group: 0,
        label,
        hint: href,
        kw,
        run: () => navigate(href, k === "home" ? { direction: "back" } : undefined),
      })),
      ...CATS.map(([k, label, kw]) => ({
        id: `cmd-cat-${k}`,
        group: 1,
        label,
        hint: counts.has(k) ? `${counts.get(k)} 篇` : `/blog/category/${k}`,
        kw: `${k} ${kw}`,
        run: () => navigate(`/blog/category/${k}`),
      })),
      ...EXPS.map(([k, label, href, hint, kw]) => ({
        id: `cmd-exp-${k}`,
        group: 2,
        label,
        hint,
        kw,
        run: () => W.location.assign(href),
      })),
      ...posts.map((p) => ({
        id: `cmd-post-${p.slug}`,
        group: 3,
        label: p.title,
        hint: `${p.categoryLabel} · ${p.dateDisplay}`,
        kw: `${p.slug} ${(p.tags || []).join(" ")}`,
        run: () => navigate(`/blog/${p.slug}`, { direction: "forward", postSlug: p.slug }),
      })),
      {
        id: "cmd-act-theme",
        group: 4,
        label: getTheme() === "dark" ? "切换到浅色模式" : "切换到深色模式",
        hint: "Theme",
        kw: "dark light theme 主题 深色 浅色",
        run: () => {
          close(false);
          toggleTheme();
        },
      },
    ];

    const q = input.value.trim().toLowerCase();
    const toks = q ? q.split(/\s+/).filter(Boolean) : [];
    const picked = toks.length
      ? entries
          .map((e) => ({ e, s: scoreEntry(e, toks) }))
          .filter((x) => x.s >= 0)
          .sort((a, b) => b.s - a.s)
          .slice(0, 16)
          .map((x) => x.e)
      : [
          ...entries.filter((e) => e.group !== 3),
          ...entries.filter((e) => e.group === 3).slice(0, 5),
        ];

    list.textContent = "";
    shown = [];
    btns = [];

    if (!picked.length) {
      const p = D.createElement("p");

      p.className = "cmd-empty";
      p.textContent = "没有匹配项。";
      list.append(p);
      if (countEl) countEl.textContent = "0 项";
      setActive(0, false);

      return;
    }

    const frag = D.createDocumentFragment();

    for (let g = 0; g < GROUPS.length; g += 1) {
      const items = picked.filter((e) => e.group === g);

      if (!items.length) continue;
      const hd = D.createElement("div");

      hd.className = "cmd-group-head";
      attr(hd, "role", "presentation");
      attr(hd, "aria-hidden", "true");
      hd.textContent = GROUPS[g];
      frag.append(hd);

      for (const e of items) {
        const i = shown.length;

        shown.push(e);
        const btn = D.createElement("button");

        btn.id = e.id;
        btn.type = "button";
        btn.className = "cmd-item";
        attr(btn, "role", "option");
        attr(btn, "aria-selected", "false");

        const lb = D.createElement("span");

        lb.className = "cmd-item__label";
        fillLabel(lb, e.label, toks);
        btn.append(lb);

        if (e.hint) {
          const h = D.createElement("span");

          h.className = "cmd-item__hint";
          h.textContent = e.hint;
          btn.append(h);
        }

        on(btn, "mouseenter", () => setActive(i, false));
        on(btn, "click", () => runEntry(e));
        btns.push(btn);
        frag.append(btn);
      }
    }

    list.append(frag);
    if (countEl) countEl.textContent = `${shown.length} 项`;
    setActive(0, false);
  };

  const openDialog = (origin?: DOMRect | null) => {
    closeAnyLightbox(true);
    restore = D.activeElement instanceof HTMLElement ? D.activeElement : null;
    open = true;
    input.value = "";
    attr(input, "aria-expanded", "true");
    overlay.hidden = false;
    render();
    input.focus();

    if (!postsCache) {
      void loadIndex().then(() => {
        if (open) render();
      });
    }

    if (!reduced()) {
      const t = rect(dialog);
      const sx = origin ? (origin.left + origin.width / 2 - (t.left + t.width / 2)) * 0.25 : 0;
      const sy = origin ? (origin.top + origin.height / 2 - (t.top + t.height / 2)) * 0.25 : -18;

      anim(
        dialog,
        [
          { opacity: 0, transform: `translate3d(${sx}px,${sy}px,0) scale(${origin ? 0.88 : 0.96})` },
          { opacity: 1, transform: "translate3d(0,0,0) scale(1)" },
        ],
        240,
      );
    }
  };

  $$("[data-cmd-close]", overlay).forEach((b) => on(b, "click", () => close(true)));
  on(input, "input", render);

  on(W, "keydown", (e) => {
    if (!open) return;
    const ev = e as KeyboardEvent;

    if (ev.key === "Escape") {
      ev.preventDefault();
      close(true);
    } else if (ev.key === "ArrowDown" || ev.key === "ArrowUp") {
      ev.preventDefault();
      setActive(active + (ev.key === "ArrowDown" ? 1 : -1), true);
    } else if (ev.key === "Enter" && shown[active]) {
      ev.preventDefault();
      runEntry(shown[active]);
    } else if (ev.key === "Tab") {
      ev.preventDefault();
      input.focus();
    }
  });

  paletteApi = {
    open: openDialog,
    toggle: (origin) => (open ? close(true) : openDialog(origin)),
  };

  return paletteApi;
}
