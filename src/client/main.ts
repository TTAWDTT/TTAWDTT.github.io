import { $$, W, on, rect } from "./dom.ts";
import { initNavbar } from "./navbar.ts";
import { initRouter } from "./router.ts";
import { initScene } from "./scene.ts";
import { initTheme } from "./theme.ts";
import { ensureTransitionInterrupts } from "./transition.ts";

function mountCurrentPage(mainEl: HTMLElement, signal: AbortSignal): void {
  switch (mainEl.dataset.page) {
    case "blog-index":
      void import("./blog-index.ts").then((m) => {
        if (!signal.aborted) m.mountBlogIndex(signal);
      });
      break;
    case "blog-post":
      void import("./blog-post.ts").then((m) => {
        if (!signal.aborted) m.mountBlogPost(signal);
      });
      break;
    case "about":
      void import("./about.ts").then((m) => {
        if (!signal.aborted) m.mountAbout(mainEl, signal);
      });
      break;
    case "papers":
      void import("./papers.ts").then((m) => {
        if (!signal.aborted) m.mountPapers(signal);
      });
      break;
    default:
      break;
  }
}

ensureTransitionInterrupts();
initTheme();
initScene();
initNavbar();
const navigate = initRouter(mountCurrentPage);

let cmdPromise: Promise<import("./command-palette.ts").PaletteApi | null> | null =
  null;
const loadPalette = () => {
  if (!cmdPromise) {
    cmdPromise = import("./command-palette.ts").then((m) =>
      m.initCommandPalette(navigate),
    );
  }

  return cmdPromise;
};

$$("[data-cmd-open]").forEach((btn) => {
  on(btn, "pointerover", () => void loadPalette(), { once: true, passive: true });
  on(btn, "click", (e) => {
    const ev = e as MouseEvent;
    const origin = rect(btn);

    void loadPalette().then((api) =>
      api?.open({ origin, keyboard: ev.detail === 0 }),
    );
  });
});

on(W, "keydown", (e) => {
  const ev = e as KeyboardEvent;

  if ((ev.metaKey || ev.ctrlKey) && ev.key.toLowerCase() === "k") {
    ev.preventDefault();
    void loadPalette().then((api) => api?.toggle({ origin: null, keyboard: true }));
  }
});
