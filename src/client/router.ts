import { $, $$, CATS, D, R, W, attr, closeAnyLightbox, on } from "./dom.ts";
import { closeMobileMenu, setCollapsedHeaderTitle, syncNavbar } from "./navbar.ts";
import { runViewTransition, type NavDirection } from "./transition.ts";

export type PageMount = (main: HTMLElement, signal: AbortSignal) => void;

const CAT_ROUTES = CATS.map(([k]) => `/blog/category/${k}`);
const CORE_ROUTES = ["/", "/about", "/blog", "/papers", ...CAT_ROUTES];
const TAB_ROUTES = ["/blog", ...CAT_ROUTES];
const NAV_ROUTES = ["/about", "/blog", "/papers"];

const cache = new Map<string, Promise<string>>();
let abortCtrl: AbortController | null = null;
let seq = 0;

const norm = (p: string) => (p.length > 1 && p.endsWith("/") ? p.slice(0, -1) : p || "/");

const parseDir = (v?: string): NavDirection | undefined =>
  v === "fade" || v === "forward" || v === "back" || v === "tab-left" || v === "tab-right"
    ? v
    : undefined;

const isInternal = (u: URL) =>
  u.origin === W.location.origin &&
  !/\.html$/.test(u.pathname) &&
  !/^\/(?:BruteScience|brutescience|cv|gaybench|ocean_solver|assets|blog-images)(?:\/|$)/.test(u.pathname);

function fetchHtml(path: string): Promise<string> {
  const k = norm(path);
  const hit = cache.get(k);

  if (hit) return hit;
  const p = fetch(k, { headers: { Accept: "text/html" } }).then((r) => {
    if (!r.ok) throw new Error(`${r.status}`);

    return r.text();
  });

  p.catch(() => cache.delete(k));
  cache.set(k, p);

  return p;
}

function prefetch(href: string): void {
  try {
    const u = new URL(href, W.location.origin);

    if (isInternal(u) && norm(u.pathname) !== norm(W.location.pathname)) {
      void fetchHtml(u.pathname).catch(() => {});
    }
  } catch {}
}

function inferDir(from: string, to: string): NavDirection {
  const ft = TAB_ROUTES.indexOf(from);
  const tt = TAB_ROUTES.indexOf(to);

  if (ft >= 0 && tt >= 0 && ft !== tt) return tt > ft ? "tab-right" : "tab-left";
  const fn = NAV_ROUTES.findIndex((r) => from === r || from.startsWith(`${r}/`));
  const tn = NAV_ROUTES.findIndex((r) => to === r || to.startsWith(`${r}/`));

  if (fn >= 0 && tn >= 0 && fn !== tn) return tn > fn ? "tab-right" : "tab-left";
  const fd = from === "/" ? 0 : from.split("/").length - 1;
  const td = to === "/" ? 0 : to.split("/").length - 1;

  return td > fd ? "forward" : td < fd ? "back" : "fade";
}

function syncHead(doc: Document): Promise<void> {
  let wait: Promise<void> = Promise.resolve();
  const katex = $<HTMLLinkElement>('link[data-page-css="katex"]', doc);

  if (katex && !$('link[data-page-css="katex"]', D.head)) {
    const href = attr(katex, "href");

    if (href) {
      const link = D.createElement("link");

      link.rel = "stylesheet";
      link.href = href;
      link.dataset.pageCss = "katex";
      wait = new Promise<void>((res) => {
        const done = () => res();

        on(link, "load", done, { once: true });
        on(link, "error", done, { once: true });
        W.setTimeout(done, 1200);
      });
      D.head.append(link);
    }
  }

  const fonts = $<HTMLStyleElement>("style[data-page-fonts]", doc);

  if (fonts?.textContent) {
    const have = new Set(
      $$("style[data-page-fonts]", D.head).flatMap((s) =>
        (s.dataset.pageFonts || "").split(",").filter(Boolean),
      ),
    );
    const need = (fonts.dataset.pageFonts || "")
      .split(",")
      .filter((id) => id && !have.has(id));

    if (need.length) {
      const st = D.createElement("style");

      st.dataset.pageFonts = need.join(",");
      st.textContent = fonts.textContent;
      D.head.append(st);
    }
  }

  return wait;
}

const vtPost = (root: ParentNode, slug: string) =>
  $(`[data-vt-post="${CSS.escape(slug)}"]`, root);

export function initRouter(onMount: PageMount) {
  const main = $(".site-main");

  if ("scrollRestoration" in history) {
    try {
      history.scrollRestoration = "manual";
    } catch {}
  }

  let currentPathKey = `${norm(W.location.pathname)}${W.location.search}`;
  let histIdx =
    history.state &&
    typeof history.state === "object" &&
    typeof (history.state as { __idx?: unknown }).__idx === "number"
      ? (history.state as { __idx: number }).__idx
      : 0;
  let scrollSaveTimer = 0;

  if (
    !history.state ||
    typeof history.state !== "object" ||
    typeof (history.state as { __idx?: unknown }).__idx !== "number"
  ) {
    try {
      history.replaceState(
        {
          ...(history.state && typeof history.state === "object"
            ? (history.state as Record<string, unknown>)
            : {}),
          __idx: histIdx,
        },
        "",
        W.location.href,
      );
    } catch {}
  }

  const saveScrollState = () => {
    scrollSaveTimer = 0;
    const prev =
      history.state && typeof history.state === "object"
        ? (history.state as Record<string, unknown>)
        : {};
    const y = Math.round(W.scrollY);

    if (prev.scrollY === y) return;
    try {
      history.replaceState({ ...prev, scrollY: y }, "", W.location.href);
    } catch {}
  };

  on(
    W,
    "scroll",
    () => {
      if (!scrollSaveTimer) scrollSaveTimer = W.setTimeout(saveScrollState, 120);
    },
    { passive: true },
  );
  on(W, "pagehide", saveScrollState, { passive: true });

  const remount = () => {
    abortCtrl?.abort();
    abortCtrl = null;
    abortCtrl = new AbortController();
    if (main) onMount(main, abortCtrl.signal);
  };

  remount();

  const go = async (
    href: string,
    opts: { direction?: NavDirection; postSlug?: string; push: boolean },
  ) => {
    const u = new URL(href, W.location.origin);

    if (!main || !isInternal(u)) {
      W.location.assign(u.href);

      return;
    }

    const from = norm(W.location.pathname);
    const to = norm(u.pathname);
    const curFull = `${from}${W.location.search}${W.location.hash}`;
    const nextFull = `${to}${u.search}${u.hash}`;
    const nextPathKey = `${to}${u.search}`;

    if (opts.push && curFull === nextFull) {
      seq += 1;

      return;
    }

    if (!opts.push && nextPathKey === currentPathKey) {
      seq += 1;
      if (u.hash) {
        const target = D.getElementById(decodeURIComponent(u.hash.slice(1)));

        if (target) {
          target.scrollIntoView({ behavior: "instant" });

          return;
        }
      }

      const savedY =
        history.state &&
        typeof history.state === "object" &&
        typeof (history.state as { scrollY?: unknown }).scrollY === "number"
          ? (history.state as { scrollY: number }).scrollY
          : 0;

      W.scrollTo({ top: savedY, behavior: "instant" });

      return;
    }

    const mySeq = ++seq;
    let html: string;

    try {
      html = await fetchHtml(to);
    } catch {
      W.location.assign(u.href);

      return;
    }

    if (mySeq !== seq) return;
    const parsed = new DOMParser().parseFromString(html, "text/html");
    const nextMain = $(".site-main", parsed);

    if (!nextMain) {
      W.location.assign(u.href);

      return;
    }

    await syncHead(parsed);
    if (mySeq !== seq) return;

    if (opts.push) saveScrollState();

    closeAnyLightbox(true);
    closeMobileMenu(true);
    setCollapsedHeaderTitle(null);

    const stateIdx =
      !opts.push &&
      history.state &&
      typeof history.state === "object" &&
      typeof (history.state as { __idx?: unknown }).__idx === "number"
        ? (history.state as { __idx: number }).__idx
        : null;
    const inferred = inferDir(from, to);
    const dir =
      opts.direction ??
      (stateIdx !== null && stateIdx !== histIdx
        ? inferred === "tab-left" || inferred === "tab-right"
          ? inferred
          : stateIdx < histIdx
            ? "back"
            : "forward"
        : inferred);
    const slug =
      opts.postSlug ??
      $("[data-article-title]", main)?.dataset.vtPost ??
      $("[data-article-title]", nextMain)?.dataset.vtPost ??
      null;
    const outEl = slug ? vtPost(main, slug) : null;
    const inEl = slug ? vtPost(nextMain, slug) : null;

    if (outEl && inEl) {
      outEl.style.viewTransitionName = inEl.style.viewTransitionName = "post-title";
    }

    R.dataset.hasNavigated = "true";

    const restoreY =
      !opts.push &&
      !u.hash &&
      history.state &&
      typeof history.state === "object" &&
      typeof (history.state as { scrollY?: unknown }).scrollY === "number"
        ? (history.state as { scrollY: number }).scrollY
        : null;

    runViewTransition(
      "nav",
      dir,
      () => {
        abortCtrl?.abort();
        abortCtrl = null;
        D.title = parsed.title;
        const desc = attr($('meta[name="description"]', parsed) || D.createElement("meta"), "content");

        if (desc) {
          const curDesc = $('meta[name="description"]', D.head);

          if (curDesc) attr(curDesc, "content", desc);
        }

        main.dataset.page = nextMain.dataset.page || "";
        main.replaceChildren(...nextMain.childNodes);
        if (opts.push) {
          histIdx += 1;
          history.pushState(
            { path: nextFull, scrollY: 0, __idx: histIdx },
            "",
            nextFull,
          );
        } else if (stateIdx !== null) {
          histIdx = stateIdx;
        }
        currentPathKey = nextPathKey;
        if (u.hash) {
          const target = D.getElementById(decodeURIComponent(u.hash.slice(1)));

          if (target) target.scrollIntoView({ behavior: "instant" });
          else W.scrollTo({ top: 0, behavior: "instant" });
        } else if (restoreY !== null) {
          W.scrollTo({ top: restoreY, behavior: "instant" });
        } else {
          W.scrollTo({ top: 0, behavior: "instant" });
        }

        syncNavbar(to, true);
        remount();
      },
      () => {
        if (inEl) inEl.style.viewTransitionName = "";
        if (outEl) outEl.style.viewTransitionName = "";
      },
    );
  };

  const navigate = (
    href: string,
    opts?: { direction?: NavDirection; postSlug?: string },
  ) => {
    void go(href, { ...opts, push: true });
  };

  on(D, "click", (e) => {
    const ev = e as MouseEvent;

    if (ev.defaultPrevented || ev.button || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) {
      return;
    }

    const a = ev.target instanceof Element ? ev.target.closest<HTMLAnchorElement>("a[href]") : null;

    if (!a || a.hasAttribute("download") || a.hasAttribute("data-no-vt") || (a.target && a.target !== "_self")) {
      return;
    }

    const raw = attr(a, "href");

    if (!raw || raw.startsWith("#")) return;
    let u: URL;

    try {
      u = new URL(raw, W.location.origin);
    } catch {
      return;
    }

    if (!isInternal(u)) return;
    if (norm(u.pathname) === norm(W.location.pathname) && u.search === W.location.search && u.hash) {
      return;
    }

    ev.preventDefault();
    navigate(u.href, {
      direction: parseDir(a.dataset.vtDir),
      postSlug: a.dataset.vtSlug,
    });
  });

  const onHover = (e: Event) => {
    const a = e.target instanceof Element ? e.target.closest<HTMLAnchorElement>("a[href]") : null;
    const raw = a && !a.hasAttribute("data-no-vt") ? attr(a, "href") : null;

    if (raw && !raw.startsWith("#")) prefetch(raw);
  };

  on(D, "pointerover", onHover, { passive: true });
  on(D, "focusin", onHover, { passive: true });
  on(D, "pointerdown", onHover, { passive: true });
  on(W, "popstate", () => void go(W.location.href, { push: false }));

  const warm = () => CORE_ROUTES.forEach(prefetch);

  if (typeof W.requestIdleCallback === "function") W.requestIdleCallback(warm, { timeout: 1500 });
  else globalThis.setTimeout(warm, 700);

  return navigate;
}
