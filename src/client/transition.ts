import { D, R, W, on, raf, reduced } from "./dom.ts";

export type NavDirection =
  | "fade"
  | "forward"
  | "back"
  | "tab-left"
  | "tab-right";

const INTERACTIVE =
  "a[href],button,[role='button'],input,textarea,select,summary,label";
const INPUTS = "input,textarea,select";

let activeVt: ViewTransition | null = null;
let attached = false;
let pending: { id: number; x: number; y: number } | null = null;

export function skipActiveTransition(): void {
  if (!activeVt) return;
  const cur = activeVt;

  activeVt = null;
  delete R.dataset.vtMode;
  delete R.dataset.navDirection;
  try {
    cur.skipTransition();
  } catch {}
}

export function ensureTransitionInterrupts(): void {
  if (attached) return;
  attached = true;

  on(
    W,
    "pointerdown",
    (e) => {
      const ev = e as PointerEvent;

      pending = null;
      if (!activeVt) return;
      skipActiveTransition();
      const t = ev.target instanceof Element ? ev.target : null;

      if (ev.isPrimary && ev.button === 0 && !t?.closest(INTERACTIVE)) {
        pending = { id: ev.pointerId, x: ev.clientX, y: ev.clientY };
      }
    },
    { capture: true, passive: true },
  );

  on(W, "pointercancel", () => {
    pending = null;
  }, { capture: true, passive: true });

  on(
    W,
    "pointerup",
    (e) => {
      const ev = e as PointerEvent;

      if (!pending || ev.pointerId !== pending.id) return;
      const p = pending;

      pending = null;
      if (ev.button !== 0 || Math.hypot(ev.clientX - p.x, ev.clientY - p.y) > 12) {
        return;
      }

      const fire = () => {
        const el = D.elementFromPoint(ev.clientX, ev.clientY)?.closest<HTMLElement>(INTERACTIVE);

        if (!el) return false;
        if (el.matches(INPUTS)) el.focus();
        el.click();

        return true;
      };

      if (!fire()) raf(() => { fire(); });
    },
    { capture: true, passive: true },
  );
}

export function runViewTransition(
  mode: "nav" | "theme",
  direction: NavDirection | null,
  updateDom: () => void | Promise<void>,
  onFinish?: () => void,
): ViewTransition | null {
  ensureTransitionInterrupts();
  skipActiveTransition();

  if (typeof D.startViewTransition !== "function" || reduced()) {
    void Promise.resolve(updateDom()).finally(() => onFinish?.());

    return null;
  }

  R.dataset.vtMode = mode;
  if (direction) R.dataset.navDirection = direction;
  else delete R.dataset.navDirection;

  const vt = D.startViewTransition(() => updateDom());

  activeVt = vt;
  vt.ready.catch(() => undefined);
  vt.updateCallbackDone.catch(() => undefined);
  vt.finished
    .catch(() => undefined)
    .finally(() => {
      if (activeVt === vt) {
        activeVt = null;
        delete R.dataset.vtMode;
        delete R.dataset.navDirection;
      }

      onFinish?.();
    });

  return vt;
}
