import { initCopyTriggers } from "./clipboard.ts";
import { $, $$, D, W, caf, on, raf, rect } from "./dom.ts";

export function mountPapers(signal: AbortSignal): void {
  const cards = $$("[data-spotlight-card]");

  if (cards.length) {
    const rects = new WeakMap<HTMLElement, DOMRect>();
    const coords = new WeakMap<HTMLElement, [number, number]>();
    const frames = new WeakMap<HTMLElement, number>();
    const active = new Set<HTMLElement>();

    const dropRects = () => active.forEach((c) => rects.delete(c));

    on(W, "scroll", dropRects, { passive: true, signal });
    on(W, "resize", dropRects, { passive: true, signal });

    for (const card of cards) {
      on(
        card,
        "mouseenter",
        () => {
          active.add(card);
          rects.set(card, rect(card));
        },
        { signal },
      );
      on(
        card,
        "mouseleave",
        () => {
          active.delete(card);
          rects.delete(card);
          coords.delete(card);
          const f = frames.get(card);

          if (f !== undefined) {
            caf(f);
            frames.delete(card);
          }
        },
        { signal },
      );
      on(
        card,
        "mousemove",
        (e) => {
          const ev = e as MouseEvent;
          let r = rects.get(card);

          if (!r) {
            r = rect(card);
            rects.set(card, r);
          }

          coords.set(card, [ev.clientX - r.left, ev.clientY - r.top]);
          if (frames.has(card)) return;
          frames.set(
            card,
            raf(() => {
              frames.delete(card);
              const pos = coords.get(card);

              if (pos) {
                card.style.setProperty("--mx", `${pos[0]}px`);
                card.style.setProperty("--my", `${pos[1]}px`);
              }
            }),
          );
        },
        { signal },
      );
    }

    on(signal, "abort", () =>
      cards.forEach((c) => {
        const f = frames.get(c);

        if (f !== undefined) caf(f);
      }),
    );
  }

  initCopyTriggers($(".site-main") ?? D, signal);
}
