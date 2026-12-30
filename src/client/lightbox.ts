import {
  $,
  $$,
  D,
  EASE_IO,
  R,
  W,
  anim,
  attr,
  cancelAnims,
  dur,
  on,
  rect,
  reduced,
  setCloseLightbox,
} from "./dom.ts";

let root: HTMLElement | null = null;
let bg: HTMLElement | null = null;
let img: HTMLImageElement | null = null;
let hud: HTMLElement | null = null;
let prevBtn: HTMLButtonElement | null = null;
let nextBtn: HTMLButtonElement | null = null;
let closeBtn: HTMLButtonElement | null = null;
let zoomBtn: HTMLButtonElement | null = null;
let counter: HTMLElement | null = null;
let caption: HTMLElement | null = null;

let gallery: HTMLImageElement[] = [];
let idx = 0;
let open = false;
let closing = false;
let epoch = 0;
let zoomed = false;
let px = 0;
let py = 0;
let prevOverflow = "";
let lastFocus: HTMLElement | null = null;

const isHumanAlt = (s: string) => {
  const t = s.trim();

  return (
    Boolean(t) &&
    !/\.(png|jpe?g|webp|gif|avif|svg)$/i.test(t) &&
    !/^[0-9a-f]{16,}(?:[._-][0-9a-z]+)*$/i.test(t) &&
    !/^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(t) &&
    !/^(?:img|image|photo|pic|fig|figure|screenshot)[_\-\s]?\d+$/i.test(t) &&
    !/^\d{4,}$/.test(t)
  );
};

const chromeEls = (): HTMLElement[] =>
  [closeBtn, prevBtn, nextBtn, hud].filter((el): el is HTMLElement => Boolean(el));

const setChromeOpacity = (val: string) => {
  chromeEls().forEach((el) => {
    el.style.opacity = val;
  });
};

const applyZoom = (animate = false) => {
  if (!img || !root || !zoomBtn) return;
  const prevTf =
    animate && !reduced()
      ? (() => {
          const t = getComputedStyle(img).transform;

          return t && t !== "none" ? t : "translate3d(0,0,0) scale(1)";
        })()
      : null;

  cancelAnims(img);
  root.classList.toggle("lightbox--zoomed", zoomed);
  zoomBtn.textContent = zoomed ? "2×" : "1×";
  attr(zoomBtn, "aria-label", zoomed ? "缩小为 1 倍" : "放大为 2 倍");
  const nextTf = zoomed ? `translate3d(${px}px,${py}px,0) scale(2)` : "";

  img.style.transform = nextTf;
  if (prevTf) {
    anim(
      img,
      [
        { transform: prevTf },
        { transform: nextTf || "translate3d(0,0,0) scale(1)" },
      ],
      dur(300),
    );
  }
};

const setZoom = (next: boolean, animate = true) => {
  const changed = next !== zoomed;

  zoomed = next;
  if (!next) px = py = 0;
  applyZoom(animate && changed);
};

const showSlide = (n: number, dir = 0) => {
  if (!img || !counter || !caption || !prevBtn || !nextBtn) return;
  const total = gallery.length;

  idx = ((n % total) + total) % total;
  const src = gallery[idx];

  setZoom(false, false);
  cancelAnims(img);
  img.style.transform = "";
  img.src = src.currentSrc || src.src;
  img.alt = src.alt || "";
  prevBtn.hidden = nextBtn.hidden = total < 2;
  counter.textContent = `${idx + 1} / ${total}`;
  const showCap = isHumanAlt(src.alt);

  caption.textContent = showCap ? src.alt.trim() : "";
  caption.hidden = !showCap;

  if (dir !== 0 && !reduced()) {
    img.animate(
      [
        { opacity: 0.25, transform: `translate3d(${dir * 42}px,0,0) scale(0.97)` },
        { opacity: 1, transform: "translate3d(0,0,0) scale(1)" },
      ],
      { duration: 240, easing: EASE_IO },
    );
  }
};

export function openLightbox(images: HTMLImageElement[], start: number): void {
  if (!root || !img || !images.length) return;
  const origin = rect(images[start] ?? images[0]);

  epoch += 1;
  cancelAnims(img);
  cancelAnims(bg);
  chromeEls().forEach(cancelAnims);
  if (bg) bg.style.opacity = "";
  setChromeOpacity("");

  gallery = images;
  open = true;
  closing = false;
  lastFocus = images[start] ?? images[0];
  prevOverflow = R.style.overflow;
  R.style.overflow = "hidden";
  showSlide(start, 0);
  root.hidden = false;
  closeBtn?.focus();

  if (reduced()) {
    bg?.animate([{ opacity: 0 }, { opacity: 1 }], {
      duration: 150,
      easing: "ease-out",
    });
    img.animate([{ opacity: 0 }, { opacity: 1 }], {
      duration: 150,
      easing: "ease-out",
    });

    return;
  }

  const d = dur(440);
  const play = () => {
    if (!img || !open) return;
    const f = rect(img);

    if (!f.width || !f.height) return;
    const dx = origin.left + origin.width / 2 - (f.left + f.width / 2);
    const dy = origin.top + origin.height / 2 - (f.top + f.height / 2);
    const s = Math.min(origin.width / f.width, origin.height / f.height);

    bg?.animate([{ opacity: 0 }, { opacity: 1 }], {
      duration: Math.round(d * 0.8),
      easing: "ease-out",
    });
    chromeEls().forEach((el) =>
      el.animate([{ opacity: 0 }, { opacity: 1 }], {
        duration: 180,
        delay: Math.round(d * 0.35),
        easing: "ease-out",
        fill: "backwards",
      }),
    );
    anim(
      img,
      [
        { transform: `translate3d(${dx}px,${dy}px,0) scale(${s})` },
        { transform: "translate3d(0,0,0) scale(1)" },
      ],
      d,
    );
  };

  if (img.complete && img.naturalWidth) play();
  else on(img, "load", play, { once: true });
}

export function closeLightbox(
  immediate = false,
  opts?: { velocity?: number },
): void {
  if ((!open && !closing) || !root || (closing && !immediate)) return;
  const myEpoch = ++epoch;
  const target = gallery[idx] ?? lastFocus;

  let finished = false;
  let guardTimer = 0;

  const done = () => {
    if (finished || myEpoch !== epoch) return;
    finished = true;
    if (guardTimer) W.clearTimeout(guardTimer);
    open = closing = false;
    setZoom(false, false);
    cancelAnims(img);
    cancelAnims(bg);
    chromeEls().forEach(cancelAnims);
    if (img) img.style.transform = "";
    if (bg) bg.style.opacity = "";
    setChromeOpacity("");
    if (root) root.hidden = true;
    R.style.overflow = prevOverflow;
    if (!immediate && target && D.contains(target)) target.focus();
  };

  if (immediate || !img) {
    done();

    return;
  }

  const curCs = getComputedStyle(img);
  const curTf =
    curCs.transform && curCs.transform !== "none"
      ? curCs.transform
      : "translate3d(0,0,0) scale(1)";
  const curBgOp = bg ? Number(getComputedStyle(bg).opacity) || 1 : 1;

  cancelAnims(img);
  cancelAnims(bg);
  chromeEls().forEach(cancelAnims);
  closing = true;

  if (reduced()) {
    bg?.animate([{ opacity: curBgOp }, { opacity: 0 }], {
      duration: 150,
      easing: "ease-out",
      fill: "forwards",
    });
    const a = img.animate([{ opacity: 1 }, { opacity: 0 }], {
      duration: 150,
      easing: "ease-out",
      fill: "forwards",
    });

    guardTimer = W.setTimeout(done, 260);
    a.finished.then(done, done);

    return;
  }

  const tr = target ? rect(target) : null;
  const inView = tr && tr.width > 0 && tr.bottom > 0 && tr.top < W.innerHeight;
  const velBoost = Math.min(110, (opts?.velocity ?? 0) * 85);
  const d = Math.max(170, Math.round(dur(360) - velBoost));

  // Measure untransformed resting rect so FLIP target is exact even from zoomed or dragged state
  img.style.transform = "";
  const cr = rect(img);

  bg?.animate([{ opacity: curBgOp }, { opacity: 0 }], {
    duration: Math.round(d * 0.85),
    easing: "ease-out",
    fill: "forwards",
  });
  chromeEls().forEach((el) => {
    const op = Number(getComputedStyle(el).opacity) || 1;

    el.animate([{ opacity: op }, { opacity: 0 }], {
      duration: Math.round(d * 0.55),
      easing: "ease-out",
      fill: "forwards",
    });
  });

  const a =
    inView && tr && cr.width > 0 && cr.height > 0
      ? (() => {
          const dx = tr.left + tr.width / 2 - (cr.left + cr.width / 2);
          const dy = tr.top + tr.height / 2 - (cr.top + cr.height / 2);
          const s = Math.min(tr.width / cr.width, tr.height / cr.height);

          return anim(
            img,
            [
              { transform: curTf, opacity: 1 },
              {
                transform: `translate3d(${dx.toFixed(1)}px,${dy.toFixed(1)}px,0) scale(${s.toFixed(4)})`,
                opacity: 0.72,
              },
            ],
            d,
            { fill: "forwards" },
          );
        })()
      : anim(
          img,
          [
            { transform: curTf, opacity: 1 },
            { transform: `${curTf} scale(0.92)`, opacity: 0 },
          ],
          Math.min(d, 220),
          { fill: "forwards" },
        );

  guardTimer = W.setTimeout(done, d + 120);
  a.finished.then(done, done);
}

let initialized = false;

export function initLightbox(): void {
  if (initialized) return;
  root = $("[data-lightbox]");
  if (!root) return;
  initialized = true;
  setCloseLightbox(closeLightbox);
  bg = $(".lightbox__backdrop", root);
  img = $<HTMLImageElement>("[data-lb-img]", root);
  hud = $(".lightbox__hud", root);
  prevBtn = $<HTMLButtonElement>("[data-lb-prev]", root);
  nextBtn = $<HTMLButtonElement>("[data-lb-next]", root);
  closeBtn = $<HTMLButtonElement>(".lightbox__close", root);
  zoomBtn = $<HTMLButtonElement>("[data-lb-zoom]", root);
  counter = $("[data-lb-counter]", root);
  caption = $("[data-lb-caption]", root);

  $$("[data-lb-close]", root).forEach((el) => on(el, "click", () => closeLightbox()));
  if (prevBtn) on(prevBtn, "click", () => showSlide(idx - 1, -1));
  if (nextBtn) on(nextBtn, "click", () => showSlide(idx + 1, 1));
  if (zoomBtn) on(zoomBtn, "click", () => setZoom(!zoomed, true));

  let pid: number | null = null;
  let sx = 0;
  let sy = 0;
  let bx = 0;
  let by = 0;
  let lastY = 0;
  let lastT = 0;
  let vy = 0;
  let moved = false;
  let axis: "x" | "y" | null = null;

  const snapBack = (fromTf: string) => {
    if (!img) return;
    const curBg = bg ? Number(getComputedStyle(bg).opacity) || 1 : 1;

    img.style.transform = "";
    if (bg) bg.style.opacity = "";
    setChromeOpacity("");
    if (!reduced()) {
      anim(
        img,
        [{ transform: fromTf }, { transform: "translate3d(0,0,0) scale(1)" }],
        260,
      );
      bg?.animate([{ opacity: curBg }, { opacity: 1 }], {
        duration: 220,
        easing: "ease-out",
      });
    }
  };

  if (img) {
    on(img, "pointerdown", (e) => {
      const ev = e as PointerEvent;

      if (ev.button !== 0 || closing) return;
      pid = ev.pointerId;
      sx = ev.clientX;
      sy = ev.clientY;
      bx = px;
      by = py;
      lastY = sy;
      lastT = performance.now();
      vy = 0;
      moved = false;
      axis = null;
      cancelAnims(img);
      img?.setPointerCapture(pid);
    });
    on(img, "pointermove", (e) => {
      const ev = e as PointerEvent;

      if (pid !== ev.pointerId || !img) return;
      const dx = ev.clientX - sx;
      const dy = ev.clientY - sy;

      if (Math.hypot(dx, dy) > 8) {
        moved = true;
        if (!zoomed && !axis) {
          axis = Math.abs(dy) >= Math.abs(dx) ? "y" : "x";
        }
      }

      if (zoomed) {
        px = bx + dx;
        py = by + dy;
        applyZoom(false);

        return;
      }

      if (axis === "y") {
        const now = performance.now();
        const dt = Math.max(1, now - lastT);
        const instVy = (ev.clientY - lastY) / dt;

        vy = vy * 0.4 + instVy * 0.6;
        lastY = ev.clientY;
        lastT = now;

        const progress = Math.min(1, Math.abs(dy) / 260);
        const scale = 1 - progress * 0.18;

        img.style.transform = `translate3d(${(dx * 0.32).toFixed(1)}px,${dy.toFixed(1)}px,0) scale(${scale.toFixed(3)})`;
        if (bg) bg.style.opacity = String(Math.max(0.16, 1 - progress * 0.76));
        setChromeOpacity(String(Math.max(0, 1 - progress * 1.4)));
      } else if (axis === "x" && gallery.length > 1) {
        img.style.transform = `translate3d(${dx.toFixed(1)}px,0,0)`;
      }
    });
    const finishPointer = (ev: PointerEvent, cancelled: boolean) => {
      if (pid !== ev.pointerId || !img) return;
      const dx = ev.clientX - sx;
      const dy = ev.clientY - sy;
      const lockedAxis = axis;

      pid = null;
      axis = null;

      if (zoomed) {
        if (!moved && !cancelled) setZoom(false, true);

        return;
      }

      if (lockedAxis === "y") {
        const curTf = img.style.transform || "translate3d(0,0,0) scale(1)";
        const freshVy = performance.now() - lastT > 90 ? 0 : Math.abs(vy);

        if (
          !cancelled &&
          (Math.abs(dy) > 110 || (freshVy > 0.75 && Math.abs(dy) > 64))
        ) {
          closeLightbox(false, { velocity: freshVy });
        } else {
          snapBack(curTf);
        }

        return;
      }

      if (lockedAxis === "x") {
        const curTf = img.style.transform || "translate3d(0,0,0)";

        if (!cancelled && gallery.length > 1 && Math.abs(dx) > 52) {
          showSlide(idx + (dx < 0 ? 1 : -1), dx < 0 ? 1 : -1);
        } else {
          snapBack(curTf);
        }

        return;
      }

      if (!moved && !cancelled) setZoom(true, true);
    };

    on(img, "pointerup", (e) => finishPointer(e as PointerEvent, false));
    on(img, "pointercancel", (e) => finishPointer(e as PointerEvent, true));
  }

  on(W, "keydown", (e) => {
    if (!open || !root) return;
    const ev = e as KeyboardEvent;
    const k = ev.key;

    if (k === "Escape") {
      ev.preventDefault();
      closeLightbox();
    } else if ((k === "ArrowLeft" || k === "ArrowRight") && gallery.length > 1) {
      ev.preventDefault();
      showSlide(idx + (k === "ArrowRight" ? 1 : -1), k === "ArrowRight" ? 1 : -1);
    } else if (k === "+" || k === "=") {
      ev.preventDefault();
      setZoom(true, true);
    } else if (k === "-" || k === "0") {
      ev.preventDefault();
      setZoom(false, true);
    } else if (k === " " && !(D.activeElement instanceof HTMLButtonElement)) {
      ev.preventDefault();
      setZoom(!zoomed, true);
    } else if (k === "Tab") {
      const btns = $$<HTMLButtonElement>("button:not([hidden])", root).filter(
        (b) => b.tabIndex >= 0,
      );

      if (!btns.length) return;
      ev.preventDefault();
      const cur = btns.indexOf(D.activeElement as HTMLButtonElement);

      btns[(cur + (ev.shiftKey ? btns.length - 1 : 1)) % btns.length].focus();
    }
  });
}
