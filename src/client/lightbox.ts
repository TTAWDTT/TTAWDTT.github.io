import { $, $$, D, R, W, anim, attr, on, rect, reduced, setCloseLightbox } from "./dom.ts";

let root: HTMLElement | null = null;
let bg: HTMLElement | null = null;
let img: HTMLImageElement | null = null;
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

const applyZoom = () => {
  if (!img || !root || !zoomBtn) return;
  root.classList.toggle("lightbox--zoomed", zoomed);
  zoomBtn.textContent = zoomed ? "2×" : "1×";
  attr(zoomBtn, "aria-label", zoomed ? "缩小为 1 倍" : "放大为 2 倍");
  img.style.transform = zoomed ? `translate3d(${px}px,${py}px,0) scale(2)` : "";
};

const setZoom = (next: boolean) => {
  zoomed = next;
  if (!next) px = py = 0;
  applyZoom();
};

const showSlide = (n: number) => {
  if (!img || !counter || !caption || !prevBtn || !nextBtn) return;
  const total = gallery.length;

  idx = ((n % total) + total) % total;
  const src = gallery[idx];

  setZoom(false);
  img.src = src.currentSrc || src.src;
  img.alt = src.alt || "";
  prevBtn.hidden = nextBtn.hidden = total < 2;
  counter.textContent = `${idx + 1} / ${total}`;
  const showCap = isHumanAlt(src.alt);

  caption.textContent = showCap ? src.alt.trim() : "";
  caption.hidden = !showCap;
};

export function openLightbox(images: HTMLImageElement[], start: number): void {
  if (!root || !img || !images.length) return;
  const origin = rect(images[start] ?? images[0]);

  gallery = images;
  open = true;
  closing = false;
  lastFocus = images[start] ?? images[0];
  prevOverflow = R.style.overflow;
  R.style.overflow = "hidden";
  showSlide(start);
  root.hidden = false;
  closeBtn?.focus();

  if (reduced()) return;
  const play = () => {
    if (!img) return;
    const f = rect(img);

    if (!f.width || !f.height) return;
    const dx = origin.left + origin.width / 2 - (f.left + f.width / 2);
    const dy = origin.top + origin.height / 2 - (f.top + f.height / 2);
    const s = Math.min(origin.width / f.width, origin.height / f.height);

    bg?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 240, easing: "ease-out" });
    anim(img, [{ transform: `translate3d(${dx}px,${dy}px,0) scale(${s})` }, { transform: "translate3d(0,0,0) scale(1)" }], 300);
  };

  if (img.complete && img.naturalWidth) play();
  else on(img, "load", play, { once: true });
}

export function closeLightbox(immediate = false): void {
  if (!open || !root || (closing && !immediate)) return;
  const target = gallery[idx] ?? lastFocus;
  const done = () => {
    open = closing = false;
    setZoom(false);
    if (root) root.hidden = true;
    R.style.overflow = prevOverflow;
    if (!immediate && target && D.contains(target)) target.focus();
  };

  if (immediate || !img || reduced() || zoomed) {
    done();

    return;
  }

  const tr = target ? rect(target) : null;
  const inView = tr && tr.width > 0 && tr.bottom > 0 && tr.top < W.innerHeight;

  closing = true;
  bg?.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 220, easing: "ease-out" });

  const a =
    inView && tr
      ? (() => {
          const cr = rect(img);
          const dx = tr.left + tr.width / 2 - (cr.left + cr.width / 2);
          const dy = tr.top + tr.height / 2 - (cr.top + cr.height / 2);
          const s = Math.min(tr.width / Math.max(1, cr.width), tr.height / Math.max(1, cr.height));

          return anim(img, [{ transform: "translate3d(0,0,0) scale(1)", opacity: 1 }, { transform: `translate3d(${dx}px,${dy}px,0) scale(${s})`, opacity: 0.72 }], 260);
        })()
      : img.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200, easing: "ease-out" });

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
  prevBtn = $<HTMLButtonElement>("[data-lb-prev]", root);
  nextBtn = $<HTMLButtonElement>("[data-lb-next]", root);
  closeBtn = $<HTMLButtonElement>(".lightbox__close", root);
  zoomBtn = $<HTMLButtonElement>("[data-lb-zoom]", root);
  counter = $("[data-lb-counter]", root);
  caption = $("[data-lb-caption]", root);

  $$("[data-lb-close]", root).forEach((el) => on(el, "click", () => closeLightbox()));
  if (prevBtn) on(prevBtn, "click", () => showSlide(idx - 1));
  if (nextBtn) on(nextBtn, "click", () => showSlide(idx + 1));
  if (zoomBtn) on(zoomBtn, "click", () => setZoom(!zoomed));

  let pid: number | null = null;
  let sx = 0;
  let sy = 0;
  let bx = 0;
  let by = 0;
  let moved = false;

  if (img) {
    on(img, "pointerdown", (e) => {
      const ev = e as PointerEvent;

      if (ev.button !== 0) return;
      pid = ev.pointerId;
      sx = ev.clientX;
      sy = ev.clientY;
      bx = px;
      by = py;
      moved = false;
      img?.setPointerCapture(pid);
    });
    on(img, "pointermove", (e) => {
      const ev = e as PointerEvent;

      if (pid !== ev.pointerId) return;
      const dx = ev.clientX - sx;
      const dy = ev.clientY - sy;

      if (Math.hypot(dx, dy) > 6) moved = true;
      if (zoomed) {
        px = bx + dx;
        py = by + dy;
        applyZoom();
      }
    });
    on(img, "pointerup", (e) => {
      const ev = e as PointerEvent;

      if (pid !== ev.pointerId) return;
      const dx = ev.clientX - sx;
      const dy = ev.clientY - sy;

      pid = null;
      if (!zoomed && Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.4) {
        if (gallery.length > 1) showSlide(idx + (dx < 0 ? 1 : -1));

        return;
      }

      if (!moved) setZoom(!zoomed);
    });
    on(img, "pointercancel", () => {
      pid = null;
    });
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
      showSlide(idx + (k === "ArrowRight" ? 1 : -1));
    } else if (k === "+" || k === "=") {
      ev.preventDefault();
      setZoom(true);
    } else if (k === "-" || k === "0") {
      ev.preventDefault();
      setZoom(false);
    } else if (k === " " && !(D.activeElement instanceof HTMLButtonElement)) {
      ev.preventDefault();
      setZoom(!zoomed);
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
