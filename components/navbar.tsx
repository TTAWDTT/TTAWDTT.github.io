import { useEffect, useLayoutEffect, useRef, useState } from "react";
import clsx from "clsx";
import { useRouter } from "next/router";

import { GithubIcon, SearchIcon } from "@/components/icons";
import { ThemeSwitch } from "@/components/theme-switch";
import { TransitionLink } from "@/components/transition-link";
import { siteConfig } from "@/config/site";
import { prefersReducedMotion } from "@/lib/view-transition";

type NavbarProps = {
  onOpenCommand: (originRect?: DOMRect | null) => void;
  collapsedTitle?: string | null;
};

export const Navbar = ({ onOpenCommand, collapsedTitle }: NavbarProps) => {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const router = useRouter();
  const navListRef = useRef<HTMLUListElement>(null);
  const pillRef = useRef<HTMLSpanElement>(null);
  const prevPillRef = useRef<{ left: number; width: number } | null>(null);
  const pillAnimRef = useRef<Animation | null>(null);
  const cmdBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    setIsMenuOpen(false);
  }, [router.asPath]);

  const isActive = (href: string) =>
    router.pathname === href || router.pathname.startsWith(`${href}/`);
  const activeIndex = siteConfig.navItems.findIndex((item) =>
    isActive(item.href),
  );

  useLayoutEffect(() => {
    const list = navListRef.current;
    const pill = pillRef.current;

    if (!list || !pill) {
      return;
    }

    const syncPill = (animate: boolean) => {
      const activeLink = list.querySelector<HTMLElement>(
        ".site-nav__link--active",
      );

      if (!activeLink) {
        pill.style.opacity = "0";
        prevPillRef.current = null;

        return;
      }

      const listRect = list.getBoundingClientRect();
      const linkRect = activeLink.getBoundingClientRect();
      const next = {
        left: linkRect.left - listRect.left,
        width: linkRect.width,
      };
      const prev = prevPillRef.current;

      pillAnimRef.current?.cancel();
      pill.style.opacity = "1";
      pill.style.width = `${next.width}px`;
      pill.style.transform = `translate3d(${next.left}px, 0, 0)`;

      if (
        animate &&
        prev &&
        !prefersReducedMotion() &&
        Math.abs(next.left - prev.left) > 1
      ) {
        const sxStart = prev.width / Math.max(1, next.width);

        pillAnimRef.current = pill.animate(
          [
            {
              transform: `translate3d(${prev.left}px, 0, 0) scaleX(${sxStart})`,
            },
            {
              transform: `translate3d(${next.left}px, 0, 0) scaleX(1)`,
            },
          ],
          {
            duration: 280,
            easing: "cubic-bezier(0.32, 0.72, 0, 1)",
          },
        );
      }

      prevPillRef.current = next;
    };

    syncPill(true);
    const onResize = () => syncPill(false);

    window.addEventListener("resize", onResize);

    return () => window.removeEventListener("resize", onResize);
  }, [activeIndex, router.pathname]);

  return (
    <header className="site-header">
      <div aria-hidden="true" className="site-header__veil" />
      <div className="site-header__inner">
        <TransitionLink className="site-brand" direction="back" href="/">
          <img
            alt={siteConfig.name}
            className="site-brand__logo"
            src="/logo.png"
          />
          <span className="site-brand__name">{siteConfig.name}</span>
        </TransitionLink>

        <button
          aria-hidden={!collapsedTitle}
          className={clsx(
            "header-collapsed-title",
            collapsedTitle && "header-collapsed-title--visible",
          )}
          tabIndex={collapsedTitle ? 0 : -1}
          type="button"
          onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
        >
          {collapsedTitle || ""}
        </button>

        <nav aria-label="主导航" className="site-nav">
          <ul ref={navListRef} className="site-nav__list">
            <span ref={pillRef} aria-hidden="true" className="nav-pill" />
            {siteConfig.navItems.map((item, idx) => {
              const active = isActive(item.href);
              const dir =
                activeIndex >= 0 && idx !== activeIndex
                  ? idx > activeIndex
                    ? "tab-right"
                    : "tab-left"
                  : "fade";

              return (
                <li key={item.key}>
                  <TransitionLink
                    aria-current={active ? "page" : undefined}
                    className={clsx(
                      "site-nav__link",
                      active && "site-nav__link--active",
                    )}
                    direction={dir}
                    href={item.href}
                  >
                    {item.label}
                  </TransitionLink>
                </li>
              );
            })}
          </ul>

          <span aria-hidden="true" className="site-nav__sep" />

          <button
            ref={cmdBtnRef}
            aria-label="打开快捷搜索"
            className="cmd-trigger"
            type="button"
            onClick={() =>
              onOpenCommand(cmdBtnRef.current?.getBoundingClientRect())
            }
          >
            <SearchIcon size={14} />
            <kbd>⌘K</kbd>
          </button>

          <a
            aria-label="GitHub"
            className="icon-btn"
            href={siteConfig.links.github}
            rel="noopener noreferrer"
            target="_blank"
          >
            <GithubIcon size={17} />
          </a>

          <ThemeSwitch />
        </nav>

        <div className="site-header__mobile">
          <button
            aria-label="打开快捷搜索"
            className="icon-btn"
            type="button"
            onClick={(event) =>
              onOpenCommand(event.currentTarget.getBoundingClientRect())
            }
          >
            <SearchIcon size={16} />
          </button>
          <ThemeSwitch />
          <button
            aria-expanded={isMenuOpen}
            aria-label="展开导航菜单"
            className="icon-btn"
            type="button"
            onClick={() => setIsMenuOpen((open) => !open)}
          >
            <svg
              aria-hidden="true"
              fill="none"
              height="18"
              stroke="currentColor"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="1.75"
              viewBox="0 0 24 24"
              width="18"
            >
              {isMenuOpen ? (
                <path d="M6 18 18 6M6 6l12 12" />
              ) : (
                <path d="M4 7h16M4 12h16M4 17h16" />
              )}
            </svg>
          </button>
        </div>
      </div>

      {isMenuOpen ? (
        <nav aria-label="移动端导航" className="site-mobile-nav">
          <ul>
            {siteConfig.navItems.map((item) => {
              const active = isActive(item.href);

              return (
                <li key={item.key}>
                  <TransitionLink
                    aria-current={active ? "page" : undefined}
                    className={clsx(
                      "site-mobile-nav__link",
                      active && "site-mobile-nav__link--active",
                    )}
                    href={item.href}
                    onClick={() => setIsMenuOpen(false)}
                  >
                    {item.label}
                  </TransitionLink>
                </li>
              );
            })}
          </ul>
        </nav>
      ) : null}
    </header>
  );
};
