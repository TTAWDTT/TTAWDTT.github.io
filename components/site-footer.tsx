import Link from "next/link";

import { siteConfig } from "@/config/site";

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="site-footer__inner">
        <span className="site-footer__copy">2026 © {siteConfig.name}</span>
        <div className="site-footer__links">
          <a
            href={siteConfig.links.github}
            rel="noopener noreferrer"
            target="_blank"
          >
            GitHub
          </a>
          <span aria-hidden="true">·</span>
          <a
            href={siteConfig.links.cnop}
            rel="noopener noreferrer"
            target="_blank"
          >
            CNOP
          </a>
          <span aria-hidden="true">·</span>
          <a href={siteConfig.links.email}>Email</a>
          <span aria-hidden="true">·</span>
          <Link href="/ocean_solver/index.html">Ocean Solver</Link>
        </div>
      </div>
    </footer>
  );
}
