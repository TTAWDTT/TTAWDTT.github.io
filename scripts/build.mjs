import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import zlib from "node:zlib";

import * as esbuild from "esbuild";

import {
  blogCategories,
  legacyCategoryRedirects,
} from "../lib/blog-categories.ts";
import { getCommandPosts, loadAllBlogPosts } from "../lib/blog.ts";
import { clearImageMetaCache } from "../lib/image-meta.ts";
import { renderAboutMain } from "../src/templates/about.ts";
import { renderBlogIndexMain } from "../src/templates/blog-index.ts";
import { renderBlogPostMain } from "../src/templates/blog-post.ts";
import { renderHomeMain } from "../src/templates/home.ts";
import { renderNotFoundMain } from "../src/templates/not-found.ts";
import { renderPapersMain } from "../src/templates/papers.ts";
import { renderRedirectHtml } from "../src/templates/redirect.ts";
import { renderShell } from "../src/templates/shell.ts";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, "..");
const OUT_DIR = path.join(ROOT, "out");
const PUBLIC_DIR = path.join(ROOT, "public");
const STYLES_DIR = path.join(ROOT, "styles");
const FONT_MANIFEST_PATH = path.join(ROOT, "scripts", "font-ext-manifest.json");

function contentHash(buf) {
  return crypto.createHash("sha256").update(buf).digest("hex").slice(0, 8);
}

function writeFileEnsureDir(filePath, content) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content);
}

function loadFontExtManifest(fontsCssRaw) {
  if (!fs.existsSync(FONT_MANIFEST_PATH)) {
    return null;
  }

  try {
    const parsed = JSON.parse(fs.readFileSync(FONT_MANIFEST_PATH, "utf8"));

    if (!parsed || !Array.isArray(parsed.tiers)) {
      return null;
    }

    const activeTiers = parsed.tiers.filter(
      (tier) =>
        tier &&
        typeof tier.id === "string" &&
        typeof tier.href === "string" &&
        typeof tier.unicodeRange === "string" &&
        Array.isArray(tier.codepoints) &&
        !fontsCssRaw.includes(tier.href),
    );

    if (activeTiers.length === 0) {
      return null;
    }

    return {
      family: parsed.family || "LXGW WenKai Local",
      weight: String(parsed.weight || "400"),
      tiers: activeTiers,
    };
  } catch {
    return null;
  }
}

function decodeBasicEntities(text) {
  return text
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) =>
      String.fromCodePoint(parseInt(hex, 16)),
    )
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number(dec)))
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

function stripKatexSubtrees(html) {
  let out = "";
  let pos = 0;

  while (pos < html.length) {
    const start = html.indexOf('<span class="katex', pos);

    if (start === -1) {
      out += html.slice(pos);
      break;
    }

    out += html.slice(pos, start);
    let depth = 0;
    let scan = start;

    while (scan < html.length) {
      const nextOpen = html.indexOf("<span", scan);
      const nextClose = html.indexOf("</span", scan);

      if (nextClose === -1) {
        scan = html.length;
        break;
      }

      if (nextOpen !== -1 && nextOpen < nextClose) {
        depth += 1;
        scan = nextOpen + 5;
      } else {
        depth -= 1;
        const closeEnd = html.indexOf(">", nextClose + 6);

        scan = closeEnd === -1 ? html.length : closeEnd + 1;

        if (depth <= 0) {
          break;
        }
      }
    }

    pos = scan;
  }

  return out;
}

function extractVisibleNonAsciiCodepoints(html) {
  const bodyMatch = html.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i);
  const body = stripKatexSubtrees(bodyMatch ? bodyMatch[1] : html);
  const visible = decodeBasicEntities(
    body
      .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
      .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
      .replace(/<[^>]+>/g, " "),
  );
  const codepoints = new Set();

  for (const ch of visible) {
    const cp = ch.codePointAt(0);

    if (cp !== undefined && cp > 0x7f) {
      codepoints.add(cp);
    }
  }

  return codepoints;
}

function tierMatchesCodepoints(tier, codepoints) {
  const ranges = tier.codepoints;

  for (const cp of codepoints) {
    let lo = 0;
    let hi = ranges.length - 1;

    while (lo <= hi) {
      const mid = (lo + hi) >>> 1;
      const [start, end] = ranges[mid];

      if (cp < start) {
        hi = mid - 1;
      } else if (cp > end) {
        lo = mid + 1;
      } else {
        return true;
      }
    }
  }

  return false;
}

function injectConditionalFonts(html, manifest) {
  if (!manifest) {
    return html;
  }

  const codepoints = extractVisibleNonAsciiCodepoints(html);

  if (codepoints.size === 0) {
    return html;
  }

  const matched = manifest.tiers.filter((tier) =>
    tierMatchesCodepoints(tier, codepoints),
  );

  if (matched.length === 0) {
    return html;
  }

  const ids = matched.map((tier) => tier.id).join(",");
  const css = matched
    .map(
      (tier) =>
        `@font-face{font-family:"${manifest.family}";src:url("${tier.href}") format("woff2");font-weight:${manifest.weight};font-style:normal;font-display:swap;unicode-range:${tier.unicodeRange};}`,
    )
    .join("");
  const tag = `<style data-page-fonts="${ids}">${css}</style>\n`;

  return html.replace("</head>", `${tag}</head>`);
}

function rewriteKatexCssWoff2Only(rawCss) {
  return rawCss.replace(
    /src:url\(fonts\/([^)]+\.woff2)\)\s*format\("woff2"\)(?:,url\(fonts\/[^)]+\)\s*format\("[^"]+"\))*/g,
    'src:url(/assets/katex-fonts/$1) format("woff2")',
  );
}

const { COPYFILE_FICLONE } = fs.constants;

async function copyFileFast(srcPath, destPath) {
  try {
    await fs.promises.copyFile(srcPath, destPath, COPYFILE_FICLONE);
  } catch {
    await fs.promises.copyFile(srcPath, destPath);
  }
}

async function syncDirectory(srcDir, destDir, preserveRootEntries = null) {
  await fs.promises.mkdir(destDir, { recursive: true });
  const srcEntries = await fs.promises.readdir(srcDir, { withFileTypes: true });
  const srcNames = new Set(srcEntries.map((e) => e.name));

  // Prune stale files in mirrored subdirectories so out/ matches public/ exactly
  if (!preserveRootEntries) {
    const existingEntries = await fs.promises.readdir(destDir, {
      withFileTypes: true,
    });

    await Promise.all(
      existingEntries
        .filter((existing) => !srcNames.has(existing.name))
        .map((existing) =>
          fs.promises.rm(path.join(destDir, existing.name), {
            recursive: true,
            force: true,
          }),
        ),
    );
  }

  const subdirs = [];
  const files = [];

  for (const entry of srcEntries) {
    const srcPath = path.join(srcDir, entry.name);
    const destPath = path.join(destDir, entry.name);

    if (entry.isDirectory()) {
      subdirs.push([srcPath, destPath]);
    } else if (entry.isFile()) {
      files.push([srcPath, destPath]);
    }
  }

  const BATCH = 24;

  for (let i = 0; i < files.length; i += BATCH) {
    await Promise.all(
      files.slice(i, i + BATCH).map(async ([srcPath, destPath]) => {
        const srcStat = await fs.promises.stat(srcPath);
        let destStat = null;

        try {
          destStat = await fs.promises.stat(destPath);
        } catch {}

        if (
          !destStat ||
          !destStat.isFile() ||
          destStat.size !== srcStat.size ||
          Math.floor(destStat.mtimeMs) !== Math.floor(srcStat.mtimeMs)
        ) {
          await copyFileFast(srcPath, destPath);
          await fs.promises.utimes(destPath, srcStat.atime, srcStat.mtime);
        }
      }),
    );
  }

  await Promise.all(
    subdirs.map(([srcPath, destPath]) => syncDirectory(srcPath, destPath, null)),
  );
}

export async function buildSite(options = {}) {
  const devMode = Boolean(options.devMode);
  const startTime = performance.now();

  clearImageMetaCache();

  // Clean hashed assets and generated HTML roots while preserving unchanged public/ copies
  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.rmSync(path.join(OUT_DIR, "assets"), { recursive: true, force: true });
  fs.rmSync(path.join(OUT_DIR, "blog"), { recursive: true, force: true });
  fs.mkdirSync(path.join(OUT_DIR, "assets", "katex-fonts"), {
    recursive: true,
  });

  // Read CSS sources + KaTeX CSS
  const resetCss = fs.readFileSync(path.join(STYLES_DIR, "reset.css"), "utf8");
  const fontsCssPath = path.join(STYLES_DIR, "fonts.css");
  const fontsCss = fs.existsSync(fontsCssPath)
    ? fs.readFileSync(fontsCssPath, "utf8")
    : "";
  const coreCssRaw = fs.readFileSync(path.join(STYLES_DIR, "core.css"), "utf8");
  const katexDistDir = path.join(ROOT, "node_modules", "katex", "dist");
  const katexCssSrc = fs.readFileSync(
    path.join(katexDistDir, "katex.min.css"),
    "utf8",
  );

  // 1-3. Run esbuild ESM code-split JS bundle, core CSS minify, and KaTeX CSS minify in parallel
  const [jsBundle, coreCssMin, katexCssMin] = await Promise.all([
    esbuild.build({
      entryPoints: { app: path.join(ROOT, "src", "client", "main.ts") },
      outdir: path.join(OUT_DIR, "assets"),
      entryNames: "[name].[hash]",
      chunkNames: "[name].[hash]",
      bundle: true,
      splitting: true,
      minify: true,
      format: "esm",
      target: "es2022",
      legalComments: "none",
      metafile: true,
    }),
    esbuild.transform(`${resetCss}\n${fontsCss}\n${coreCssRaw}`, {
      loader: "css",
      minify: true,
      legalComments: "none",
    }),
    esbuild.transform(rewriteKatexCssWoff2Only(katexCssSrc), {
      loader: "css",
      minify: true,
      legalComments: "none",
    }),
  ]);

  let appOutKey = "";
  let appJsName = "";
  let appJsBytes = Buffer.alloc(0);
  const outputs = jsBundle.metafile.outputs;
  const outKeyByEntry = new Map();
  const allJsChunks = [];

  for (const [outRel, info] of Object.entries(outputs)) {
    if (!outRel.endsWith(".js")) continue;
    const baseName = path.basename(outRel);
    const fullPath = path.resolve(ROOT, outRel);
    const bytes = fs.readFileSync(fullPath);

    allJsChunks.push({
      name: baseName,
      raw: bytes.length,
      gz: zlib.gzipSync(bytes, { level: 9 }).length,
    });

    if (info.entryPoint) {
      outKeyByEntry.set(info.entryPoint, outRel);
      if (info.entryPoint.endsWith("src/client/main.ts")) {
        appOutKey = outRel;
        appJsName = baseName;
        appJsBytes = bytes;
      }
    }
  }

  const collectStaticDeps = (startKey, includeSelf = false) => {
    const visited = new Set();
    const stack = startKey ? [startKey] : [];

    while (stack.length > 0) {
      const cur = stack.pop();
      const meta = outputs[cur];

      if (!meta) continue;
      if (includeSelf || cur !== startKey) {
        visited.add(`/assets/${path.basename(cur)}`);
      }

      for (const imp of meta.imports || []) {
        if (imp.kind === "import-statement" && !visited.has(`/assets/${path.basename(imp.path)}`)) {
          stack.push(imp.path);
        }
      }
    }

    return Array.from(visited);
  };

  const basePreloads = collectStaticDeps(appOutKey, false);
  const preloadsFor = (entryFile) => {
    const chunkKey = entryFile ? outKeyByEntry.get(entryFile) : null;
    const routeDeps = chunkKey ? collectStaticDeps(chunkKey, true) : [];

    return Array.from(new Set([...basePreloads, ...routeDeps]));
  };

  const routePreloads = {
    home: basePreloads,
    "not-found": basePreloads,
    "blog-index": preloadsFor("src/client/blog-index.ts"),
    "blog-post": preloadsFor("src/client/blog-post.ts"),
    about: preloadsFor("src/client/about.ts"),
    papers: preloadsFor("src/client/papers.ts"),
  };

  const coreCssBytes = Buffer.from(coreCssMin.code, "utf8");
  const coreCssName = `core.${contentHash(coreCssBytes)}.css`;

  writeFileEnsureDir(path.join(OUT_DIR, "assets", coreCssName), coreCssBytes);

  const katexCssBytes = Buffer.from(katexCssMin.code, "utf8");
  const katexCssName = `katex.${contentHash(katexCssBytes)}.css`;

  writeFileEnsureDir(path.join(OUT_DIR, "assets", katexCssName), katexCssBytes);

  const katexFontsDir = path.join(katexDistDir, "fonts");
  const katexWoff2Files = fs
    .readdirSync(katexFontsDir)
    .filter((name) => name.endsWith(".woff2"))
    .sort();

  for (const fontFile of katexWoff2Files) {
    fs.copyFileSync(
      path.join(katexFontsDir, fontFile),
      path.join(OUT_DIR, "assets", "katex-fonts", fontFile),
    );
  }

  // 4. Load optional CJK ext font manifest (owned by opt-media-fonts)
  const fontExtManifest = loadFontExtManifest(fontsCss);

  // 5. Single-pass O(N) blog post load
  const posts = loadAllBlogPosts();

  const assets = {
    coreCss: `/assets/${coreCssName}`,
    katexCss: `/assets/${katexCssName}`,
    appJs: `/assets/${appJsName}`,
    routePreloads,
    devMode,
  };

  const emitHtml = (relOutPath, html) => {
    const withFonts = injectConditionalFonts(html, fontExtManifest);

    writeFileEnsureDir(path.join(OUT_DIR, relOutPath), withFonts);
  };

  let routeCount = 0;
  let mathRouteCount = 0;

  // Core routes
  emitHtml(
    "index.html",
    renderShell({
      pathname: "/",
      pageType: "home",
      mainHtml: renderHomeMain(posts.slice(0, 6)),
      assets,
    }),
  );
  routeCount += 1;

  emitHtml(
    "about.html",
    renderShell({
      title: "About",
      pathname: "/about",
      pageType: "about",
      mainHtml: renderAboutMain(),
      assets,
    }),
  );
  routeCount += 1;

  emitHtml(
    "papers.html",
    renderShell({
      title: "Papers",
      pathname: "/papers",
      pageType: "papers",
      mainHtml: renderPapersMain(),
      assets,
    }),
  );
  routeCount += 1;

  emitHtml(
    "blog.html",
    renderShell({
      title: "Blogs",
      pathname: "/blog",
      pageType: "blog-index",
      mainHtml: renderBlogIndexMain(posts),
      assets,
    }),
  );
  routeCount += 1;

  emitHtml(
    "404.html",
    renderShell({
      title: "404",
      pathname: "/404",
      pageType: "not-found",
      mainHtml: renderNotFoundMain(),
      assets,
    }),
  );
  routeCount += 1;

  // Canonical blog category pages
  for (const category of blogCategories) {
    emitHtml(
      path.join("blog", "category", `${category.key}.html`),
      renderShell({
        title: `${category.label} · Blogs`,
        pathname: `/blog/category/${category.key}`,
        pageType: "blog-index",
        mainHtml: renderBlogIndexMain(posts, category.key),
        assets,
      }),
    );
    routeCount += 1;
  }

  // Compact legacy category redirects (< 600 B each)
  for (const [legacyKey, target] of Object.entries(legacyCategoryRedirects)) {
    writeFileEnsureDir(
      path.join(OUT_DIR, "blog", "category", `${legacyKey}.html`),
      renderRedirectHtml(target.href),
    );
    routeCount += 1;
  }

  // Individual blog posts
  for (const post of posts) {
    if (post.hasMath) {
      mathRouteCount += 1;
    }

    emitHtml(
      path.join("blog", `${post.slug}.html`),
      renderShell({
        title: post.title,
        description: post.excerpt,
        pathname: `/blog/${post.slug}`,
        pageType: "blog-post",
        hasMath: post.hasMath,
        mainHtml: renderBlogPostMain(post),
        assets,
      }),
    );
    routeCount += 1;
  }

  // 6. Shared command palette search index
  const searchIndexBytes = Buffer.from(
    JSON.stringify(getCommandPosts(posts)),
    "utf8",
  );

  writeFileEnsureDir(path.join(OUT_DIR, "search-index.json"), searchIndexBytes);

  // 7. Mirror public/ verbatim into out/ (incremental mtime/size sync + CoW FICLONE)
  if (fs.existsSync(PUBLIC_DIR)) {
    await syncDirectory(PUBLIC_DIR, OUT_DIR, true);
  }

  // 7b. Emit lowercase /brutescience/ redirect on case-sensitive filesystems (Linux CI / GitHub Pages)
  const bsCanonicalDir = path.join(OUT_DIR, "BruteScience");
  const bsLowerDir = path.join(OUT_DIR, "brutescience");

  if (fs.existsSync(path.join(bsCanonicalDir, "index.html"))) {
    const sameDir =
      fs.existsSync(bsLowerDir) &&
      fs.statSync(bsCanonicalDir).ino === fs.statSync(bsLowerDir).ino;

    if (!sameDir) {
      const bsRedirectHtml =
        '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="refresh" content="0;url=/BruteScience/"><link rel="canonical" href="https://ttawdtt.github.io/BruteScience/"><title>Redirecting to BruteScience</title><script>(function(){window.location.replace("/BruteScience/"+window.location.search+window.location.hash)})();</script></head><body><p>Redirecting to <a href="/BruteScience/">/BruteScience/</a>.</p></body></html>\n';

      writeFileEnsureDir(path.join(bsLowerDir, "index.html"), bsRedirectHtml);
    }
  }

  // 8. GitHub Pages .nojekyll marker
  writeFileEnsureDir(path.join(OUT_DIR, ".nojekyll"), "");

  const elapsedMs = performance.now() - startTime;
  const stats = {
    elapsedMs,
    routeCount,
    postCount: posts.length,
    mathRouteCount,
    katexWoff2Count: katexWoff2Files.length,
    fontExtActive: Boolean(fontExtManifest),
    appJs: {
      name: appJsName,
      raw: appJsBytes.length,
      gz: zlib.gzipSync(appJsBytes, { level: 9 }).length,
    },
    jsChunks: allJsChunks,
    coreCss: {
      name: coreCssName,
      raw: coreCssBytes.length,
      gz: zlib.gzipSync(coreCssBytes, { level: 9 }).length,
    },
    katexCss: {
      name: katexCssName,
      raw: katexCssBytes.length,
      gz: zlib.gzipSync(katexCssBytes, { level: 9 }).length,
    },
    searchIndex: {
      raw: searchIndexBytes.length,
      gz: zlib.gzipSync(searchIndexBytes, { level: 9 }).length,
    },
  };

  if (!options.silent) {
    const kb = (n) => `${(n / 1024).toFixed(2)} KB`;

    console.log(
      `Built ${stats.routeCount} routes (${stats.postCount} posts, ${stats.mathRouteCount} math) in ${stats.elapsedMs.toFixed(1)} ms`,
    );
    console.log(
      `  JS: ${stats.appJs.name} — ${kb(stats.appJs.raw)} raw / ${kb(stats.appJs.gz)} gz`,
    );
    console.log(
      `  CSS: ${stats.coreCss.name} — ${kb(stats.coreCss.raw)} raw / ${kb(stats.coreCss.gz)} gz`,
    );
    console.log(
      `  KaTeX: ${stats.katexCss.name} — ${kb(stats.katexCss.raw)} raw / ${kb(stats.katexCss.gz)} gz (${stats.katexWoff2Count} woff2 fonts)`,
    );
    console.log(
      `  Search index: ${kb(stats.searchIndex.raw)} raw / ${kb(stats.searchIndex.gz)} gz | Font ext manifest: ${stats.fontExtActive ? "active" : "fallback"}`,
    );
  }

  return stats;
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  const devMode = process.argv.includes("--dev");
  const silent = process.argv.includes("--silent");

  await buildSite({ devMode, silent });
}
