import type { NextRouter } from "next/router";

import { flushSync } from "react-dom";

export type NavDirection =
  | "fade"
  | "forward"
  | "back"
  | "tab-left"
  | "tab-right";

type TransitionOptions = {
  direction?: NavDirection;
  postSlug?: string;
};

type InterruptedPointer = {
  pointerId: number;
  x: number;
  y: number;
};

let activeTransition: ViewTransition | null = null;
let activePostSlug: string | null = null;
let interruptAttached = false;
let interruptedPointer: InterruptedPointer | null = null;
const slugListeners = new Set<() => void>();
const INTERACTIVE_SELECTOR =
  "a[href], button, [role='button'], input, textarea, select, summary, label";

function ensureInterruptListener() {
  if (interruptAttached || typeof window === "undefined") {
    return;
  }

  interruptAttached = true;
  window.addEventListener(
    "pointerdown",
    (event: PointerEvent) => {
      interruptedPointer = null;

      if (!activeTransition) {
        return;
      }

      activeTransition.skipTransition();
      activeTransition = null;
      delete document.documentElement.dataset.vtMode;
      delete document.documentElement.dataset.navDirection;

      // Elements participating in an active View Transition do not receive
      // pointer hit-tests, so pointerdown falls through to a non-interactive
      // ancestor and suppresses the native click on the underlying control.
      const targetEl = event.target instanceof Element ? event.target : null;

      if (
        event.isPrimary &&
        event.button === 0 &&
        !targetEl?.closest(INTERACTIVE_SELECTOR)
      ) {
        interruptedPointer = {
          pointerId: event.pointerId,
          x: event.clientX,
          y: event.clientY,
        };
      }
    },
    { capture: true, passive: true },
  );

  window.addEventListener(
    "pointerup",
    (event: PointerEvent) => {
      if (
        !interruptedPointer ||
        event.pointerId !== interruptedPointer.pointerId
      ) {
        return;
      }

      const start = interruptedPointer;

      interruptedPointer = null;

      if (
        event.button !== 0 ||
        Math.hypot(event.clientX - start.x, event.clientY - start.y) > 12
      ) {
        return;
      }

      const targetX = event.clientX;
      const targetY = event.clientY;
      const replayClick = () => {
        const hit = document.elementFromPoint(targetX, targetY);
        const interactive = hit?.closest<HTMLElement>(INTERACTIVE_SELECTOR);

        interactive?.click();
      };

      const immediate = document
        .elementFromPoint(targetX, targetY)
        ?.closest<HTMLElement>(INTERACTIVE_SELECTOR);

      if (immediate) {
        immediate.click();
      } else {
        window.requestAnimationFrame(replayClick);
      }
    },
    { capture: true, passive: true },
  );
}

export function getTransitionPostSlug() {
  return activePostSlug;
}

export function setTransitionPostSlug(slug: string | null) {
  activePostSlug = slug;
  slugListeners.forEach((listener) => listener());
}

export function subscribeTransitionSlug(listener: () => void) {
  slugListeners.add(listener);

  return () => {
    slugListeners.delete(listener);
  };
}

export function prefersReducedMotion() {
  return (
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

export function navigateWithTransition(
  router: NextRouter,
  href: string,
  options: TransitionOptions = {},
) {
  if (href === router.asPath) {
    return Promise.resolve(true);
  }

  if (activeTransition) {
    activeTransition.skipTransition();
    activeTransition = null;
  }

  ensureInterruptListener();

  const root = document.documentElement;
  const reduceMotion = prefersReducedMotion();
  const direction: NavDirection = options.direction ?? "fade";

  root.dataset.hasNavigated = "true";

  if (typeof document.startViewTransition !== "function" || reduceMotion) {
    setTransitionPostSlug(options.postSlug ?? null);
    delete root.dataset.vtMode;
    delete root.dataset.navDirection;

    return router.push(href);
  }

  // Commit the shared view-transition-name before capturing the old snapshot.
  flushSync(() => {
    setTransitionPostSlug(options.postSlug ?? null);
  });

  root.dataset.vtMode = "nav";
  root.dataset.navDirection = direction;

  let pushResult: Promise<boolean> = Promise.resolve(true);

  const transition = document.startViewTransition(() => {
    pushResult = router.push(href).catch(() => false);

    return pushResult.then(() => undefined);
  });

  activeTransition = transition;

  transition.finished
    .catch(() => undefined)
    .finally(() => {
      if (activeTransition === transition) {
        activeTransition = null;
        delete root.dataset.vtMode;
        delete root.dataset.navDirection;
      }
    });

  return pushResult;
}
