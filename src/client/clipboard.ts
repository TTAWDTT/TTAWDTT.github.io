import { $$, D, W, on } from "./dom.ts";

const timers = new WeakMap<Element, number>();

async function writeClip(text: string): Promise<boolean> {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);

      return true;
    } catch {}
  }

  const ta = D.createElement("textarea");

  ta.value = text;
  ta.readOnly = true;
  ta.style.cssText = "position:fixed;opacity:0;pointer-events:none";
  D.body.append(ta);
  ta.select();
  let ok = false;

  try {
    ok = D.execCommand("copy");
  } catch {}
  ta.remove();

  return ok;
}

export function bindCopy(
  btn: HTMLButtonElement,
  getText: () => string,
  copiedCls: string,
  signal: AbortSignal,
  idle = btn.textContent?.trim() || "复制",
): void {
  on(signal, "abort", () => {
    const t = timers.get(btn);

    if (t !== undefined) {
      W.clearTimeout(t);
      timers.delete(btn);
    }
  });

  on(
    btn,
    "click",
    () => {
      const prev = timers.get(btn);

      if (prev !== undefined) W.clearTimeout(prev);
      void writeClip(getText()).then((ok) => {
        if (signal.aborted) return;
        btn.textContent = ok ? "✓ 已复制" : "复制失败";
        btn.classList.toggle(copiedCls, ok);
        timers.set(
          btn,
          W.setTimeout(() => {
            timers.delete(btn);
            btn.textContent = idle;
            btn.classList.remove(copiedCls);
          }, 1600),
        );
      });
    },
    { signal },
  );
}

export function initCopyTriggers(root: ParentNode, signal: AbortSignal): void {
  $$<HTMLButtonElement>("[data-copy-text]", root).forEach((btn) => {
    bindCopy(
      btn,
      () => btn.dataset.copyText || "",
      btn.classList.contains("cite-copy-btn")
        ? "cite-copy-btn--copied"
        : "inline-copy-btn--copied",
      signal,
      btn.dataset.copyLabel || btn.textContent?.trim() || "复制",
    );
  });
}
