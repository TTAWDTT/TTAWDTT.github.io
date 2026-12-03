import type { CommandPostItem } from "@/lib/blog";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import clsx from "clsx";
import { useRouter } from "next/router";
import { useTheme } from "next-themes";

import { SearchIcon } from "@/components/icons";
import { toggleThemeWithRipple } from "@/components/theme-switch";
import { siteConfig } from "@/config/site";
import { blogCategories } from "@/lib/blog-categories";
import {
  navigateWithTransition,
  prefersReducedMotion,
} from "@/lib/view-transition";

type CommandPaletteProps = {
  open: boolean;
  onClose: () => void;
  originRect?: DOMRect | null;
  posts?: CommandPostItem[];
};

type CommandEntry = {
  id: string;
  group: string;
  label: string;
  hint?: string;
  run: () => void;
};

export function CommandPalette({
  open,
  onClose,
  originRect,
  posts = [],
}: CommandPaletteProps) {
  const router = useRouter();
  const { resolvedTheme, setTheme } = useTheme();
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const restoreFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) {
      return;
    }

    restoreFocusRef.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    setQuery("");
    setActiveIndex(0);
    window.requestAnimationFrame(() => inputRef.current?.focus());

    return () => {
      restoreFocusRef.current?.focus();
    };
  }, [open]);

  useLayoutEffect(() => {
    if (!open || prefersReducedMotion()) {
      return;
    }

    const dialog = dialogRef.current;

    if (!dialog) {
      return;
    }

    const target = dialog.getBoundingClientRect();
    const startX = originRect
      ? originRect.left +
        originRect.width / 2 -
        (target.left + target.width / 2)
      : 0;
    const startY = originRect
      ? originRect.top +
        originRect.height / 2 -
        (target.top + target.height / 2)
      : -18;
    const startScale = originRect ? 0.88 : 0.96;

    dialog.animate(
      [
        {
          opacity: 0,
          transform: `translate3d(${startX * 0.25}px, ${startY * 0.25}px, 0) scale(${startScale})`,
        },
        { opacity: 1, transform: "translate3d(0, 0, 0) scale(1)" },
      ],
      {
        duration: 240,
        easing: "cubic-bezier(0.32, 0.72, 0, 1)",
      },
    );
  }, [open, originRect]);

  const entries = useMemo<CommandEntry[]>(() => {
    const isDark = resolvedTheme !== "light";
    const list: CommandEntry[] = [
      {
        id: "nav-home",
        group: "页面",
        label: "Home",
        hint: "/",
        run: () =>
          void navigateWithTransition(router, "/", { direction: "back" }),
      },
      ...siteConfig.navItems.map((item) => ({
        id: `nav-${item.key}`,
        group: "页面",
        label: item.label,
        hint: item.href,
        run: () => void navigateWithTransition(router, item.href),
      })),
      ...blogCategories.map((category) => ({
        id: `cat-${category.key}`,
        group: "分类",
        label: category.label,
        hint: `/blog/category/${category.key}`,
        run: () =>
          void navigateWithTransition(router, `/blog/category/${category.key}`),
      })),
      {
        id: "act-theme",
        group: "操作",
        label: isDark ? "切换到浅色模式" : "切换到深色模式",
        hint: "Theme",
        run: () => toggleThemeWithRipple(setTheme, isDark ? "light" : "dark"),
      },
    ];

    for (const post of posts) {
      list.push({
        id: `post-${post.slug}`,
        group: "文章",
        label: post.title,
        hint: `${post.categoryLabel} · ${post.dateDisplay}`,
        run: () =>
          void navigateWithTransition(router, `/blog/${post.slug}`, {
            direction: "forward",
            postSlug: post.slug,
          }),
      });
    }

    return list;
  }, [posts, resolvedTheme, router, setTheme]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();

    if (!q) {
      return entries.slice(0, 12);
    }

    return entries
      .filter(
        (item) =>
          item.label.toLowerCase().includes(q) ||
          item.group.toLowerCase().includes(q) ||
          (item.hint || "").toLowerCase().includes(q),
      )
      .slice(0, 14);
  }, [entries, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    if (!open) {
      return;
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      } else if (event.key === "ArrowDown") {
        event.preventDefault();
        setActiveIndex((index) =>
          filtered.length > 0 ? (index + 1) % filtered.length : 0,
        );
      } else if (event.key === "ArrowUp") {
        event.preventDefault();
        setActiveIndex((index) =>
          filtered.length > 0
            ? (index - 1 + filtered.length) % filtered.length
            : 0,
        );
      } else if (event.key === "Enter" && filtered[activeIndex]) {
        event.preventDefault();
        filtered[activeIndex].run();
        onClose();
      } else if (event.key === "Tab") {
        event.preventDefault();
        inputRef.current?.focus();
      }
    };

    window.addEventListener("keydown", onKeyDown);

    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, filtered, activeIndex, onClose]);

  if (!open) {
    return null;
  }

  return (
    <div
      aria-label="快捷命令面板"
      aria-modal="true"
      className="cmd-overlay"
      role="dialog"
    >
      <button
        aria-label="关闭命令面板"
        className="cmd-backdrop"
        tabIndex={-1}
        type="button"
        onClick={onClose}
      />
      <div ref={dialogRef} className="cmd-dialog">
        <div className="cmd-input-row">
          <SearchIcon size={15} />
          <input
            ref={inputRef}
            aria-label="搜索页面或文章"
            className="cmd-input"
            placeholder="跳转页面、搜索文章或执行操作…"
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          <kbd className="cmd-kbd">ESC</kbd>
        </div>

        <div className="cmd-list" role="listbox">
          {filtered.length > 0 ? (
            filtered.map((entry, index) => (
              <button
                key={entry.id}
                aria-selected={index === activeIndex}
                className={clsx(
                  "cmd-item",
                  index === activeIndex && "cmd-item--active",
                )}
                role="option"
                style={{ animationDelay: `${Math.min(index, 8) * 22}ms` }}
                type="button"
                onClick={() => {
                  entry.run();
                  onClose();
                }}
                onMouseEnter={() => setActiveIndex(index)}
              >
                <span className="cmd-item__left">
                  <span className="cmd-item__group">{entry.group}</span>
                  <span className="cmd-item__label">{entry.label}</span>
                </span>
                {entry.hint ? (
                  <span className="cmd-item__hint">{entry.hint}</span>
                ) : null}
              </button>
            ))
          ) : (
            <p className="cmd-empty">没有匹配项。</p>
          )}
        </div>
      </div>
    </div>
  );
}
