import {
  $,
  $$,
  D,
  EASE,
  W,
  anim,
  attr,
  cancelAnims,
  dur,
  on,
  reduced,
  slidePill,
  type PillBox,
} from "./dom.ts";

let navList: HTMLElement | null = null;
let navPill: HTMLElement | null = null;
let titleBtn: HTMLButtonElement | null = null;
let menuBtn: HTMLButtonElement | null = null;
let mobileNav: HTMLElement | null = null;
let prevPill: PillBox | null = null;
let menuOpen = false;
let menuClosing = false;
let menuEpoch = 0;

const isActive = (p: string, href: string) =>
  p === href || p.startsWith(`${href}/`);

const syncPill = (animate: boolean) => {
  if (navList && navPill) {
    prevPill = slidePill(
      navList,
      navPill,
      ".site-nav__link--active",
      prevPill,
      animate,
    );
  }
};

function openMobileMenu(): void {
  if (!menuBtn || !mobileNav) return;
  if (menuOpen && !menuClosing) return;
  const interrupting = menuClosing;
  const cs = interrupting ? getComputedStyle(mobileNav) : null;
  const curTf =
    cs && cs.transform && cs.transform !== "none" ? cs.transform : null;
  const curOp = cs ? Number(cs.opacity) || 0 : 0;

  menuEpoch += 1;
  menuClosing = false;
  menuOpen = true;
  cancelAnims(mobileNav);
  mobileNav.hidden = false;
  attr(menuBtn, "aria-expanded", "true");

  const d = dur(360);

  if (reduced()) {
    mobileNav.animate([{ opacity: curOp }, { opacity: 1 }], {
      duration: 150,
      easing: "ease-out",
    });

    return;
  }

  anim(
    mobileNav,
    [
      {
        opacity: interrupting ? curOp : 0,
        transform: curTf ?? "translate3d(0,-10px,0) scale(0.95,0.84)",
      },
      { opacity: 1, transform: "translate3d(0,0,0) scale(1)" },
    ],
    d,
  );

  if (!interrupting) {
    const links = $$("[data-mobile-nav-link]", mobileNav);
    const baseDelay = Math.round(d * 0.42);

    links.forEach((lnk, i) => {
      lnk.animate(
        [
          { opacity: 0, transform: "translate3d(0,-5px,0)" },
          { opacity: 1, transform: "translate3d(0,0,0)" },
        ],
        {
          duration: 150,
          delay: baseDelay + i * 25,
          easing: EASE,
          fill: "backwards",
        },
      );
    });
  }
}

export function closeMobileMenu(immediate = false): void {
  if (!menuBtn || !mobileNav) return;
  if (!menuOpen && !menuClosing) {
    attr(menuBtn, "aria-expanded", "false");
    mobileNav.hidden = true;

    return;
  }

  const myEpoch = ++menuEpoch;

  menuOpen = false;
  attr(menuBtn, "aria-expanded", "false");

  let done = false;
  let guardTimer = 0;

  const finish = () => {
    if (done || myEpoch !== menuEpoch) return;
    done = true;
    if (guardTimer) W.clearTimeout(guardTimer);
    menuClosing = false;
    if (mobileNav) {
      mobileNav.hidden = true;
      cancelAnims(mobileNav);
    }
  };

  if (immediate) {
    cancelAnims(mobileNav);
    finish();

    return;
  }

  const cs = getComputedStyle(mobileNav);
  const curTf =
    cs.transform && cs.transform !== "none"
      ? cs.transform
      : "translate3d(0,0,0) scale(1)";
  const curOp = Number(cs.opacity) || 1;

  cancelAnims(mobileNav);
  menuClosing = true;

  const d = dur(280);

  if (reduced()) {
    const a = mobileNav.animate([{ opacity: curOp }, { opacity: 0 }], {
      duration: 150,
      easing: "ease-out",
      fill: "forwards",
    });

    guardTimer = W.setTimeout(finish, 260);
    a.finished.then(finish, finish);

    return;
  }

  const a = anim(
    mobileNav,
    [
      { opacity: curOp, transform: curTf },
      { opacity: 0, transform: "translate3d(0,-8px,0) scale(0.96,0.88)" },
    ],
    d,
    { fill: "forwards" },
  );

  guardTimer = W.setTimeout(finish, d + 120);
  a.finished.then(finish, finish);
}

export function syncNavbar(pathname: string, animate: boolean): void {
  closeMobileMenu(true);

  if (navList) {
    const links = $$<HTMLAnchorElement>(".site-nav__link", navList);
    const activeIdx = links.findIndex((a) =>
      isActive(pathname, attr(a, "href") || ""),
    );

    links.forEach((a, i) => {
      const cur = i === activeIdx;

      a.classList.toggle("site-nav__link--active", cur);
      attr(a, "aria-current", cur ? "page" : null);
      a.dataset.vtDir =
        activeIdx >= 0 && i !== activeIdx
          ? i > activeIdx
            ? "tab-right"
            : "tab-left"
          : "fade";
    });
  }

  $$<HTMLAnchorElement>("[data-mobile-nav-link]").forEach((a) => {
    const cur = isActive(pathname, attr(a, "href") || "");

    a.classList.toggle("site-mobile-nav__link--active", cur);
    attr(a, "aria-current", cur ? "page" : null);
  });

  syncPill(animate);
}

let titleVisible = false;

export function setCollapsedHeaderTitle(title: string | null): void {
  setCollapsedHeaderProgress(title, title ? 1 : 0);
}

export function setCollapsedHeaderProgress(
  title: string | null,
  progress: number,
): void {
  if (!titleBtn) return;
  const p = title ? Math.max(0, Math.min(1, progress)) : 0;
  const snapped = reduced() ? (p >= 0.5 ? 1 : 0) : p;
  const vis = snapped > 0.5;

  if ((titleBtn.textContent || "") !== (title ?? "")) {
    titleBtn.textContent = title ?? "";
  }

  titleBtn.style.opacity = snapped > 0.005 ? (snapped * 0.96).toFixed(3) : "0";
  titleBtn.style.transform = reduced()
    ? "translate3d(0,0,0)"
    : `translate3d(0,${((1 - snapped) * 14).toFixed(1)}px,0)`;

  if (vis !== titleVisible) {
    titleVisible = vis;
    titleBtn.classList.toggle("header-collapsed-title--visible", vis);
    attr(titleBtn, "aria-hidden", vis ? "false" : "true");
    titleBtn.tabIndex = vis ? 0 : -1;
  }
}

export function initNavbar(): void {
  navList = $("[data-nav-list]");
  navPill = $("[data-nav-pill]");
  titleBtn = $<HTMLButtonElement>("[data-header-title]");
  menuBtn = $<HTMLButtonElement>("[data-menu-toggle]");
  mobileNav = D.getElementById("site-mobile-nav");

  if (titleBtn) {
    on(titleBtn, "click", () =>
      W.scrollTo({ top: 0, behavior: reduced() ? "auto" : "smooth" }),
    );
  }

  if (menuBtn) {
    on(menuBtn, "click", () => {
      if (!mobileNav || !menuBtn) return;
      if (menuOpen) closeMobileMenu(false);
      else openMobileMenu();
    });
  }

  on(D, "keydown", (e) => {
    if ((e as KeyboardEvent).key === "Escape" && menuOpen) {
      closeMobileMenu(false);
      menuBtn?.focus();
    }
  });

  on(D, "pointerdown", (e) => {
    if (
      menuOpen &&
      !(e.target instanceof Element && e.target.closest(".site-header"))
    ) {
      closeMobileMenu(false);
    }
  });

  syncPill(false);
  on(W, "resize", () => syncPill(false), { passive: true });
  void D.fonts?.ready.then(() => syncPill(false));
}
