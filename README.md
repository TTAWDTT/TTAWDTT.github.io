# TTAWDTT.github.io

Personal site built with a zero-framework Node 24 static site generator (`scripts/build.mjs`), vanilla TypeScript + `esbuild`, and build-time KaTeX rendering.

## Development

```bash
npm ci
npm run dev
```

Open the local site at `http://127.0.0.1:3000` or `http://localhost:3000`.
Do not open `0.0.0.0`; it is a bind address, not a browser target.
The dev server pins `127.0.0.1:3000` with clean extensionless URL routing, file watching, and SSE live reload.

## Verification & Build

```bash
npx tsc --noEmit && npm run build
```

Static output is written to `out/` with `out/.nojekyll` for GitHub Pages.

## Site structure

- All routes share a persistent looping snowfall-in-forest video backdrop (`public/scenes/snowfall-forest.mp4`) with editorial film grading and a static poster fallback under `prefers-reduced-motion`.
- `/` shows the editorial overview, recent posts, and timeline; `/about` shows the bio, research interests, and contact links.
- `/blog` and `/blog/category/{agent,meteorology,misc,shijie}` list all posts with category tabs, `/` keyboard search, `?q=` / `?tag=` URL sync, and tag filters.
- `/papers` lists publications from `data/papers.ts`.
- Route navigation uses interruptible View Transitions with shared post-title morphs, persistent background video, elastic sliding nav/tab indicators, FLIP filter reordering, and an interactive image lightbox gallery with zoom.
- Press `Cmd+K` or `Ctrl+K` anywhere to open the command palette.

## Blog editing

Store blog posts as Markdown files in:

```text
content/blog
```

Each post title comes from frontmatter `title` or the first `# Heading` in the file. If neither is present, the file name is used.

```md
---
date: 2026-12-01
category: 气象学
tags: 气象学, CNOP
source: CNOP
---

# Article title
```

`category` accepts `Agent`, `气象学`, `杂谈`, or `Shijie` (legacy aliases map into these categories). Category pages are generated at:

```text
/blog/category/agent
/blog/category/meteorology
/blog/category/misc
/blog/category/shijie
```

Legacy category routes (`/blog/category/tech`, `/blog/category/diary`, `/blog/category/essay`) remain exported as compact redirect pages to `/blog` or `/blog/category/misc`.

Markdown supports pipe-delimited tables, Obsidian image wikilinks (`![[file.png]]`, resolved from `public/blog-images/` unless prefixed with `/`), build-time image dimension injection, and KaTeX math (`$...$` inline, `$$...$$` display, and standalone `\[...\]` display blocks).

## Deployment

GitHub Pages is deployed by `.github/workflows/pages.yml` on every push to `main` using Node 24 (`npm ci && npx tsc --noEmit && npm run build`).

## License

Licensed under the [MIT license](./LICENSE).
