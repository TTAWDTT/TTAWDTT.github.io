import type { MouseEvent } from "react";

import { FC, useEffect, useState } from "react";
import { useTheme } from "next-themes";

import { MoonFilledIcon, SunFilledIcon } from "@/components/icons";

export function toggleThemeWithRipple(
  setTheme: (theme: string) => void,
  nextTheme: "dark" | "light",
  origin?: { x: number; y: number },
) {
  const reduceMotion = window.matchMedia(
    "(prefers-reduced-motion: reduce)",
  ).matches;

  if (typeof document.startViewTransition !== "function" || reduceMotion) {
    setTheme(nextTheme);

    return;
  }

  const x = origin?.x ?? window.innerWidth / 2;
  const y = origin?.y ?? window.innerHeight / 2;
  const endRadius = Math.hypot(
    Math.max(x, window.innerWidth - x),
    Math.max(y, window.innerHeight - y),
  );
  const root = document.documentElement;

  root.dataset.vtMode = "theme";
  delete root.dataset.navDirection;

  const transition = document.startViewTransition(() => {
    setTheme(nextTheme);
  });

  transition.ready
    .then(() => {
      const clipPath = [
        `circle(0px at ${x}px ${y}px)`,
        `circle(${endRadius}px at ${x}px ${y}px)`,
      ];

      root.animate(
        { clipPath },
        {
          duration: 420,
          easing: "cubic-bezier(0.32, 0.72, 0, 1)",
          pseudoElement: "::view-transition-new(root)",
        },
      );
    })
    .catch(() => undefined);

  transition.finished
    .catch(() => undefined)
    .finally(() => {
      if (root.dataset.vtMode === "theme") {
        delete root.dataset.vtMode;
      }
    });
}

export const ThemeSwitch: FC = () => {
  const [isMounted, setIsMounted] = useState(false);
  const { setTheme, resolvedTheme } = useTheme();
  const isDark = resolvedTheme !== "light";

  useEffect(() => {
    setIsMounted(true);
  }, []);

  const handleToggle = (event: MouseEvent<HTMLButtonElement>) => {
    toggleThemeWithRipple(setTheme, isDark ? "light" : "dark", {
      x: event.clientX,
      y: event.clientY,
    });
  };

  if (!isMounted) {
    return <span aria-hidden className="inline-block h-8 w-8" />;
  }

  return (
    <button
      aria-label={isDark ? "切换到浅色模式" : "切换到深色模式"}
      className="icon-btn"
      type="button"
      onClick={handleToggle}
    >
      {isDark ? <SunFilledIcon size={17} /> : <MoonFilledIcon size={17} />}
    </button>
  );
};
