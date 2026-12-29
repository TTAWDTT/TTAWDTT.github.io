import { siteConfig } from "../../config/site.ts";
import { escapeAttr, escapeHtml } from "./escape.ts";
import {
  chevronLeftIcon,
  chevronRightIcon,
  closeIcon,
  githubIcon,
  menuIcon,
  moonIcon,
  searchIcon,
  sunIcon,
} from "./icons.ts";

export type PageType =
  | "home"
  | "about"
  | "papers"
  | "blog-index"
  | "blog-post"
  | "not-found";

export type BuildAssets = {
  coreCss: string;
  katexCss: string;
  appJs: string;
  routePreloads?: Partial<Record<PageType, readonly string[]>>;
  devMode?: boolean;
};

export type ShellOptions = {
  title?: string;
  description?: string;
  pathname: string;
  pageType: PageType;
  hasMath?: boolean;
  mainHtml: string;
  assets: BuildAssets;
  pageFontStyleHtml?: string;
};

const THEME_INIT_SCRIPT = `(()=>{try{var t=localStorage.getItem("ttawdtt-theme-dark")==="light"?"light":"dark",r=document.documentElement;r.classList.remove("dark","light");r.classList.add(t);r.style.colorScheme=t}catch(e){document.documentElement.classList.add("dark")}})();`;

const DEV_RELOAD_SCRIPT = `<script>(()=>{var es=new EventSource("/__dev_reload");es.onmessage=()=>location.reload();})();</script>`;

function isNavActive(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}

function renderThemeButton(): string {
  return `<button aria-label="切换主题" class="icon-btn theme-toggle" type="button" data-theme-toggle>${sunIcon(17, "theme-icon theme-icon--sun")}${moonIcon(17, "theme-icon theme-icon--moon")}</button>`;
}

export function renderShell(options: ShellOptions): string {
  const {
    title,
    description,
    pathname,
    pageType,
    hasMath = false,
    mainHtml,
    assets,
    pageFontStyleHtml = "",
  } = options;

  const pageTitle = title ? `${title} · ${siteConfig.name}` : siteConfig.name;
  const pageDescription = description || siteConfig.description;
  const activeNavIndex = siteConfig.navItems.findIndex((item) =>
    isNavActive(pathname, item.href),
  );

  const desktopNavItems = siteConfig.navItems
    .map((item, idx) => {
      const active = isNavActive(pathname, item.href);
      const dir =
        activeNavIndex >= 0 && idx !== activeNavIndex
          ? idx > activeNavIndex
            ? "tab-right"
            : "tab-left"
          : "fade";

      return `<li><a${active ? ' aria-current="page"' : ""} class="site-nav__link${active ? " site-nav__link--active" : ""}" href="${escapeAttr(item.href)}" data-nav-key="${escapeAttr(item.key)}" data-vt-dir="${dir}">${escapeHtml(item.label)}</a></li>`;
    })
    .join("");

  const mobileNavItems = siteConfig.navItems
    .map((item) => {
      const active = isNavActive(pathname, item.href);

      return `<li><a${active ? ' aria-current="page"' : ""} class="site-mobile-nav__link${active ? " site-mobile-nav__link--active" : ""}" href="${escapeAttr(item.href)}" data-mobile-nav-link>${escapeHtml(item.label)}</a></li>`;
    })
    .join("");

  const katexLink = hasMath
    ? `<link rel="stylesheet" href="${escapeAttr(assets.katexCss)}" data-page-css="katex" />`
    : "";

  const modulePreloads = (assets.routePreloads?.[pageType] ?? [])
    .map((href) => `<link rel="modulepreload" href="${escapeAttr(href)}" />`)
    .join("");

  const devScript = assets.devMode ? DEV_RELOAD_SCRIPT : "";

  return `<!DOCTYPE html>
<html lang="zh-CN" data-scroll-behavior="smooth">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="viewport-fit=cover, width=device-width, initial-scale=1.0" />
<title>${escapeHtml(pageTitle)}</title>
<meta property="og:title" content="${escapeAttr(pageTitle)}" />
<meta name="description" content="${escapeAttr(pageDescription)}" />
<meta property="og:description" content="${escapeAttr(pageDescription)}" />
<link rel="icon" href="/favicon.ico" sizes="any" />
<link rel="icon" type="image/png" href="/logo.png" />
<link rel="apple-touch-icon" href="/logo.png" />
<link rel="preload" href="/fonts/lxgw-wenkai-ui.woff2" as="font" type="font/woff2" crossorigin="anonymous" />
<link rel="preload" href="/fonts/plus-jakarta-sans-normal.woff2" as="font" type="font/woff2" crossorigin="anonymous" />
<link rel="preload" href="/scenes/snowfall-forest.jpg" as="image" fetchpriority="high" />
<script>${THEME_INIT_SCRIPT}</script>
<link rel="stylesheet" href="${escapeAttr(assets.coreCss)}" />
${katexLink}${modulePreloads}${pageFontStyleHtml}
</head>
<body>
<div class="site-shell">
  <div aria-hidden="true" class="scene-stage" data-playing="false" data-scene="snowfall-forest">
    <div class="scene-stage__media">
      <img alt="" class="scene-stage__poster" decoding="async" fetchpriority="high" src="/scenes/snowfall-forest.jpg" width="1280" height="720" />
      <video class="scene-stage__video" disablepictureinpicture disableremoteplayback loop muted playsinline poster="/scenes/snowfall-forest.jpg" preload="none">
        <source src="/scenes/snowfall-forest.mp4" type="video/mp4" />
      </video>
    </div>
    <div class="scene-stage__vignette"></div>
  </div>

  <header class="site-header">
    <div aria-hidden="true" class="site-header__veil"></div>
    <div class="site-header__inner">
      <a class="site-brand" href="/" data-vt-dir="back">
        <img alt="${escapeAttr(siteConfig.name)}" class="site-brand__logo" src="/logo.png" width="28" height="28" decoding="async" />
        <span class="site-brand__name">${escapeHtml(siteConfig.name)}</span>
      </a>

      <button aria-hidden="true" class="header-collapsed-title" tabindex="-1" title="点击回到顶部" type="button" data-header-title></button>

      <nav aria-label="主导航" class="site-nav">
        <div class="site-nav__track">
          <span aria-hidden="true" class="nav-pill" data-nav-pill></span>
          <ul class="site-nav__list" data-nav-list>${desktopNavItems}</ul>
        </div>
        <span aria-hidden="true" class="site-nav__sep"></span>
        <button aria-label="打开快捷搜索" class="cmd-trigger" type="button" data-cmd-open>${searchIcon(14)}<kbd>⌘K</kbd></button>
        <a aria-label="GitHub" class="icon-btn" href="${escapeAttr(siteConfig.links.github)}" rel="noopener noreferrer" target="_blank">${githubIcon(17)}</a>
        ${renderThemeButton()}
      </nav>

      <div class="site-header__mobile">
        <button aria-label="打开快捷搜索" class="icon-btn" type="button" data-cmd-open>${searchIcon(16)}</button>
        ${renderThemeButton()}
        <button aria-controls="site-mobile-nav" aria-expanded="false" aria-label="展开导航菜单" class="icon-btn menu-toggle" type="button" data-menu-toggle>${menuIcon(18, "menu-icon--open")}${closeIcon(18, "menu-icon--close")}</button>
      </div>
    </div>

    <nav id="site-mobile-nav" aria-label="移动端导航" class="site-mobile-nav" hidden>
      <ul>${mobileNavItems}</ul>
    </nav>
  </header>

  <div class="site-body">
    <main class="site-main" data-page="${pageType}">${mainHtml}</main>
    <footer class="site-footer">
      <div class="site-footer__inner">
        <span class="site-footer__copy">2026 © ${escapeHtml(siteConfig.name)}</span>
        <div class="site-footer__links">
          <a href="${escapeAttr(siteConfig.links.github)}" rel="noopener noreferrer" target="_blank">GitHub</a>
          <span aria-hidden="true">·</span>
          <a href="${escapeAttr(siteConfig.links.cnop)}" rel="noopener noreferrer" target="_blank">CNOP</a>
          <span aria-hidden="true">·</span>
          <a href="${escapeAttr(siteConfig.links.email)}">Email</a>
          <span aria-hidden="true">·</span>
          <a href="/ocean_solver/index.html" data-no-vt>Ocean Solver</a>
        </div>
      </div>
    </footer>
  </div>

  <div aria-label="快捷命令面板" aria-modal="true" class="cmd-overlay" role="dialog" data-cmd-overlay hidden>
    <button aria-label="关闭命令面板" class="cmd-backdrop" tabindex="-1" type="button" data-cmd-close></button>
    <div class="cmd-dialog" data-cmd-dialog>
      <div class="cmd-input-row">
        ${searchIcon(15)}
        <input aria-autocomplete="list" aria-controls="cmd-listbox" aria-expanded="false" aria-label="搜索页面或文章" autocomplete="off" class="cmd-input" placeholder="跳转页面、搜索文章或执行操作…" role="combobox" spellcheck="false" type="search" data-cmd-input />
        <kbd class="cmd-kbd">ESC</kbd>
      </div>
      <div id="cmd-listbox" class="cmd-list" role="listbox" data-cmd-list></div>
      <div class="cmd-footer">
        <span class="cmd-footer__hints"><kbd>↑↓</kbd> 选择 · <kbd>↵</kbd> 打开 · <kbd>ESC</kbd> 关闭</span>
        <span data-cmd-count></span>
      </div>
    </div>
  </div>

  <div aria-label="图片预览" aria-modal="true" class="lightbox" role="dialog" data-lightbox hidden>
    <button aria-label="关闭预览" class="lightbox__backdrop" tabindex="-1" type="button" data-lb-close></button>
    <div class="lightbox__stage" data-lb-stage>
      <img alt="" class="lightbox__img" data-lb-img />
    </div>
    <button aria-label="上一张" class="lightbox__nav lightbox__nav--prev" type="button" data-lb-prev hidden>${chevronLeftIcon(20)}</button>
    <button aria-label="下一张" class="lightbox__nav lightbox__nav--next" type="button" data-lb-next hidden>${chevronRightIcon(20)}</button>
    <button aria-label="关闭" class="lightbox__close" type="button" data-lb-close>×</button>
    <div class="lightbox__hud" data-lb-hud>
      <span class="lightbox__counter" data-lb-counter></span>
      <span class="lightbox__caption" data-lb-caption hidden></span>
      <button aria-label="切换缩放" class="lightbox__zoom" type="button" data-lb-zoom>1×</button>
    </div>
  </div>
</div>
<script type="module" src="${escapeAttr(assets.appJs)}"></script>
${devScript}
</body>
</html>`;
}
