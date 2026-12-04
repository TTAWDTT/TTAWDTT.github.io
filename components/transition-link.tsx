import type { AnchorHTMLAttributes, MouseEvent, ReactNode } from "react";
import type { NavDirection } from "@/lib/view-transition";

import Link from "next/link";
import { useRouter } from "next/router";

import { navigateWithTransition, prefetchRoute } from "@/lib/view-transition";

type TransitionLinkProps = AnchorHTMLAttributes<HTMLAnchorElement> & {
  href: string;
  direction?: NavDirection;
  transitionSlug?: string;
  children: ReactNode;
};

function isPlainLeftClick(event: MouseEvent<HTMLAnchorElement>) {
  return (
    event.button === 0 &&
    !event.metaKey &&
    !event.ctrlKey &&
    !event.shiftKey &&
    !event.altKey
  );
}

export function TransitionLink({
  href,
  direction,
  transitionSlug,
  onClick,
  onPointerEnter,
  onFocus,
  target,
  children,
  ...props
}: TransitionLinkProps) {
  const router = useRouter();

  const handleClick = (event: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(event);

    if (
      event.defaultPrevented ||
      target === "_blank" ||
      !isPlainLeftClick(event) ||
      href.startsWith("http") ||
      href.startsWith("mailto:") ||
      href.startsWith("#") ||
      href.endsWith(".html")
    ) {
      return;
    }

    event.preventDefault();
    void navigateWithTransition(router, href, {
      direction,
      postSlug: transitionSlug,
    });
  };

  return (
    <Link
      {...props}
      href={href}
      target={target}
      onClick={handleClick}
      onFocus={(event) => {
        onFocus?.(event);
        void prefetchRoute(router, href);
      }}
      onPointerEnter={(event) => {
        onPointerEnter?.(event);
        void prefetchRoute(router, href);
      }}
    >
      {children}
    </Link>
  );
}
