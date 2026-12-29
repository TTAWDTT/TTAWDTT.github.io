import { $$, D, R, W, anim, attr, on, rect } from "./dom.ts";
import { pauseScene, resumeScene } from "./scene.ts";
import { runViewTransition } from "./transition.ts";

const KEY = "ttawdtt-theme-dark";

export const getTheme = (): "dark" | "light" =>
  R.classList.contains("light") ? "light" : "dark";

const syncLabels = (m: "dark" | "light") => {
  const label = m === "dark" ? "切换到浅色模式" : "切换到深色模式";

  $$("[data-theme-toggle]").forEach((b) => attr(b, "aria-label", label));
};

export function toggleTheme(origin?: { x: number; y: number }): void {
  const next = getTheme() === "dark" ? "light" : "dark";
  const x = origin?.x ?? W.innerWidth / 2;
  const y = origin?.y ?? W.innerHeight / 2;
  const r = Math.hypot(
    Math.max(x, W.innerWidth - x),
    Math.max(y, W.innerHeight - y),
  );
  const wasPlaying = pauseScene();

  const vt = runViewTransition(
    "theme",
    null,
    () => {
      R.classList.remove("dark", "light");
      R.classList.add(next);
      R.style.colorScheme = next;
      syncLabels(next);
      try {
        localStorage.setItem(KEY, next);
      } catch {}
    },
    () => resumeScene(wasPlaying),
  );

  vt?.ready
    .then(() => {
      anim(
        R,
        { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${r}px at ${x}px ${y}px)`] },
        380,
        { pseudoElement: "::view-transition-new(root)" },
      );
    })
    .catch(() => {});
}

export function initTheme(): void {
  syncLabels(getTheme());
  on(D, "click", (e) => {
    const ev = e as MouseEvent;
    const btn =
      ev.target instanceof Element
        ? ev.target.closest<HTMLButtonElement>("[data-theme-toggle]")
        : null;

    if (!btn) return;
    let { clientX: x, clientY: y } = ev;

    if (!x && !y) {
      const b = rect(btn);

      x = b.left + b.width / 2;
      y = b.top + b.height / 2;
    }

    toggleTheme({ x, y });
  });
}
