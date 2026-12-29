export const W = window;
export const D = document;
export const R = D.documentElement;
export const EASE = "cubic-bezier(0.32, 0.72, 0, 1)";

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
    pill.style.opacity = "0";

    return null;
  }

  const cr = rect(container);
  const ar = rect(active);

  if (!ar.width) return prev;

  const next: PillBox = {
    left: ar.left - cr.left,
    top: withY ? ar.top - cr.top : 0,
    width: ar.width,
    height: ar.height,
  };

  pillAnims.get(pill)?.cancel();
  pill.style.opacity = "1";
  pill.style.width = `${next.width}px`;
  if (withY) pill.style.height = `${next.height}px`;
  pill.style.transform = `translate3d(${next.left}px,${next.top}px,0)`;

  if (
    doAnimate &&
    prev &&
    !reduced() &&
    (Math.abs(next.left - prev.left) > 1 ||
      (withY && Math.abs(next.top - prev.top) > 1))
  ) {
    const sx = prev.width / Math.max(1, next.width);

    pillAnims.set(
      pill,
      anim(
        pill,
        [
          {
            transform: `translate3d(${prev.left}px,${prev.top}px,0) scaleX(${sx})`,
          },
          { transform: `translate3d(${next.left}px,${next.top}px,0) scaleX(1)` },
        ],
        280,
      ),
    );
  }

  return next;
}
