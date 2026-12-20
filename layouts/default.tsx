import type { ReactNode } from "react";
import type { CommandPostItem } from "@/lib/blog";

import { useEffect, useState } from "react";
import { useRouter } from "next/router";

import { CommandPalette } from "@/components/command-palette";
import { Navbar } from "@/components/navbar";
import { SceneCanvas } from "@/components/scene-canvas";
import { SiteFooter } from "@/components/site-footer";
import { blogCategories } from "@/lib/blog-categories";
import { prefetchRoute } from "@/lib/view-transition";

const CORE_ROUTES = [
  "/",
  "/about",
  "/blog",
  "/papers",
  ...blogCategories.map((category) => `/blog/category/${category.key}`),
];

type SiteShellProps = {
  commandPosts?: CommandPostItem[];
  children: ReactNode;
};

export function SiteShell({ commandPosts, children }: SiteShellProps) {
  const router = useRouter();
  const [commandOpen, setCommandOpen] = useState(false);
  const [commandOrigin, setCommandOrigin] = useState<DOMRect | null>(null);
  const [collapsedTitle, setCollapsedTitle] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const warmCoreRoutes = () => {
      if (cancelled) {
        return;
      }

      for (const route of CORE_ROUTES) {
        void prefetchRoute(router, route);
      }
    };

    const timer = window.setTimeout(warmCoreRoutes, 700);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [router]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setCommandOrigin(null);
        setCommandOpen((open) => !open);
      }
    };

    const onTitleChange = (event: Event) => {
      const detail = (event as CustomEvent<string | null>).detail;

      setCollapsedTitle(detail ?? null);
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("ttawdtt:header-title", onTitleChange);

    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("ttawdtt:header-title", onTitleChange);
    };
  }, []);

  return (
    <div className="site-shell">
      <SceneCanvas />

      <Navbar
        collapsedTitle={collapsedTitle}
        onOpenCommand={(rect) => {
          setCommandOrigin(rect ?? null);
          setCommandOpen(true);
        }}
      />
      <div className="site-body">
        <main className="site-main">{children}</main>
        <SiteFooter />
      </div>

      <CommandPalette
        open={commandOpen}
        originRect={commandOrigin}
        posts={commandPosts}
        onClose={() => setCommandOpen(false)}
      />
    </div>
  );
}
