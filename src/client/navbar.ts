import { $, $$, D, W, attr, on, reduced, slidePill, type PillBox } from "./dom.ts";

let navList: HTMLElement | null = null;
let navPill: HTMLElement | null = null;
let titleBtn: HTMLButtonElement | null = null;
let menuBtn: HTMLButtonElement | null = null;
let mobileNav: HTMLElement | null = null;
let prevPill: PillBox | null = null;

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

export function closeMobileMenu(): void {
  if (!menuBtn || !mobileNav) return;
  attr(menuBtn, "aria-expanded", "false");
  mobileNav.hidden = true;
}

export function syncNavbar(pathname: string, animate: boolean): void {
  closeMobileMenu();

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

export function setCollapsedHeaderTitle(title: string | null): void {
  if (!titleBtn) return;
  const vis = Boolean(title);

  titleBtn.textContent = title ?? "";
  titleBtn.classList.toggle("header-collapsed-title--visible", vis);
  attr(titleBtn, "aria-hidden", vis ? "false" : "true");
  titleBtn.tabIndex = vis ? 0 : -1;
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
      const open = mobileNav.hidden;

      mobileNav.hidden = !open;
      attr(menuBtn, "aria-expanded", String(open));
    });
  }

  on(D, "keydown", (e) => {
    if ((e as KeyboardEvent).key === "Escape" && mobileNav && !mobileNav.hidden) {
      closeMobileMenu();
      menuBtn?.focus();
    }
  });

  on(D, "pointerdown", (e) => {
    if (
      mobileNav &&
      !mobileNav.hidden &&
      !(e.target instanceof Element && e.target.closest(".site-header"))
    ) {
      closeMobileMenu();
    }
  });

  syncPill(false);
  on(W, "resize", () => syncPill(false), { passive: true });
  void D.fonts?.ready.then(() => syncPill(false));
}
