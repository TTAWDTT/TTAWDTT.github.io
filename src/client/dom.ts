export const W = window;
export const D = document;
export const R = D.documentElement;
export const EASE = "cubic-bezier(0.32, 0.72, 0, 1)";
export const EASE_IO = "ease-in-out";

export let closeAnyLightbox: (immediate?: boolean) => void = () => {};
export const setCloseLightbox = (fn: (immediate?: boolean) => void): void => {
  closeAnyLightbox = fn;
};

export const CATS = [
  ["agent", "Agent", "agents ai agent 智能体"],
  ["meteorology", "气象学", "cnop climate weather 气象"],
  ["misc", "杂谈", "随笔 日记 essay diary notes tech 技术"],
  ["shijie", "Shijie", ""],
] as const;

export const $ = <T extends Element = HTMLElement>(
  sel: string,
  root: ParentNode = D,
): T | null => root.querySelector<T>(sel);

export const $$ = <T extends Element = HTMLElement>(
  sel: string,
  root: ParentNode = D,
): T[] => [...root.querySelectorAll<T>(sel)];

export const on = (
  target: EventTarget,
  type: string,
  fn: EventListenerOrEventListenerObject,
  opts?: boolean | AddEventListenerOptions,
): void => target.addEventListener(type, fn, opts);

export const attr = (
  el: Element,
  name: string,
  val?: string | null,
): string | null | void => {
  if (val === undefined) return el.getAttribute(name);
  if (val === null) el.removeAttribute(name);
  else el.setAttribute(name, val);
};

export const rect = (el: Element): DOMRect => el.getBoundingClientRect();

export const raf = (fn: FrameRequestCallback): number =>
  W.requestAnimationFrame(fn);

export const caf = (id: number): void => W.cancelAnimationFrame(id);

export const reduced = (): boolean =>
  W.matchMedia("(prefers-reduced-motion: reduce)").matches;

export const isDesktop = (): boolean =>
  W.matchMedia("(min-width: 641px)").matches;

export const dur = (mobileMs: number, keyboard = false): number => {
  if (reduced()) return 150;
  const base = isDesktop() ? Math.round((mobileMs * 2) / 3) : mobileMs;

  return keyboard ? Math.round(base * 0.8) : base;
};

export const cancelAnims = (el: Element | null | undefined): void => {
  el?.getAnimations?.().forEach((a) => a.cancel());
};

export const anim = (
  el: Element,
  kf: Keyframe[] | PropertyIndexedKeyframes,
  duration: number,
  extra?: KeyframeAnimationOptions,
): Animation => el.animate(kf, { duration, easing: EASE, ...extra });

export type PillBox = { left: number; top: number; width: number; height: number };

const pillAnims = new WeakMap<Element, Animation>();

export function slidePill(
  container: Element,
  pill: HTMLElement,
  activeSel: string,
  prev: PillBox | null,
  doAnimate: boolean,
  withY = false,
): PillBox | null {
  const active = $<HTMLElement>(activeSel, container);

  if (!active) {
    pillAnims.get(pill)?.cancel();
    pillAnims.delete(pill);
    pill.style.opacity = "0";

    return null;
  }

  const cr = rect(container);
  const ar = rect(active);

  if (!ar.width) return prev;

  const running = pillAnims.get(pill);
  let start = prev;

  if (running && running.playState === "running") {
    const live = rect(pill);

    if (live.width > 0) {
      start = {
        left: live.left - cr.left,
        top: withY ? live.top - cr.top : 0,
        width: live.width,
        height: live.height,
      };
    }
  }

  const next: PillBox = {
    left: ar.left - cr.left,
    top: withY ? ar.top - cr.top : 0,
    width: ar.width,
    height: ar.height,
  };

  running?.cancel();
  pillAnims.delete(pill);
  pill.style.opacity = "1";
  pill.style.width = `${next.width}px`;
  if (withY) pill.style.height = `${next.height}px`;
  pill.style.transform = `translate3d(${next.left}px,${next.top}px,0)`;

  const dx = start ? next.left - start.left : 0;
  const dy = start && withY ? next.top - start.top : 0;

  if (!doAnimate || !start || (Math.abs(dx) <= 1 && Math.abs(dy) <= 1)) {
    return next;
  }

  if (reduced()) {
    pillAnims.set(
      pill,
      pill.animate([{ opacity: 0.45 }, { opacity: 1 }], {
        duration: 150,
        easing: "ease-out",
      }),
    );

    return next;
  }

  const invW = Math.max(1, next.width);
  const startSx = start.width / invW;
  const sameRow = !withY || Math.abs(dy) <= 6;
  const d = dur(410);

  if (sameRow && Math.abs(dx) > 4) {
    const movingRight = dx > 0;
    const midLeft = movingRight
      ? start.left + dx * 0.22
      : next.left;
    const midRight = movingRight
      ? next.left + next.width
      : start.left + start.width + dx * 0.22;
    const rawSpan = Math.max(next.width, midRight - midLeft);
    const midSx = Math.min(2.3, rawSpan / invW);
    const clampedMidLeft = movingRight
      ? Math.max(start.left, next.left + next.width - midSx * invW)
      : next.left;

    pillAnims.set(
      pill,
      anim(
        pill,
        [
          {
            offset: 0,
            transform: `translate3d(${start.left.toFixed(1)}px,${start.top.toFixed(1)}px,0) scale(${startSx.toFixed(3)},1)`,
          },
          {
            offset: 0.42,
            transform: `translate3d(${clampedMidLeft.toFixed(1)}px,${next.top.toFixed(1)}px,0) scale(${midSx.toFixed(3)},0.85)`,
          },
          {
            offset: 1,
            transform: `translate3d(${next.left.toFixed(1)}px,${next.top.toFixed(1)}px,0) scale(1,1)`,
          },
        ],
        d,
      ),
    );
  } else {
    pillAnims.set(
      pill,
      anim(
        pill,
        [
          {
            transform: `translate3d(${start.left.toFixed(1)}px,${start.top.toFixed(1)}px,0) scale(${startSx.toFixed(3)},1)`,
          },
          {
            transform: `translate3d(${next.left.toFixed(1)}px,${next.top.toFixed(1)}px,0) scale(1,1)`,
          },
        ],
        d,
      ),
    );
  }

  return next;
}
