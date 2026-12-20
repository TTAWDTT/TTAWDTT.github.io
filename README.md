# TTAWDTT.github.io

Personal site built with Next.js 16 (Pages Router static export), Tailwind CSS v4, and KaTeX.

## Development

```bash
bun install
bun run dev
```

Open the local site at `http://127.0.0.1:3000` or `http://localhost:3000`.
Do not open `0.0.0.0`; it is a bind address, not a browser target.
The dev script pins port `3000` so it is not affected by a shell-level `PORT`
environment variable.

The default dev script uses webpack for a steadier Windows local preview. If you
want to test Turbopack explicitly, run:

```bash
bun run dev:turbo
```

## Site structure

- All routes share a persistent looping 1080p snowfall-in-forest video backdrop (`public/scenes/snowfall-forest.mp4`) with dark editorial film grading and a static poster fallback under `prefers-reduced-motion`.
- `/` shows the dark editorial overview, recent posts, and timeline; `/about` shows the bio, research interests, and contact links.
- `/blog` and `/blog/category/{agent,meteorology,misc,shijie}` list all posts with category tabs, search, and tag filters.
- `/papers` lists publications from `data/papers.ts`.
- Route navigation uses interruptible View Transitions with shared post-title morphs, unified blog category stage geometry, elastic sliding nav/tab indicators, FLIP filter reordering, and FLIP image lightbox zoom, with `prefers-reduced-motion` fallbacks.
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

Legacy category routes (`/blog/category/tech`, `/blog/category/diary`, `/blog/category/essay`) remain exported and redirect to `/blog` or `/blog/category/misc`.

Markdown supports pipe-delimited tables, Obsidian image wikilinks (`![[file.png]]`, resolved from `public/blog-images/` unless prefixed with `/`), and KaTeX math (`$...$` inline, `$$...$$` display, and standalone `\[...\]` display blocks).

```bash
bun run build
```

## Deployment

GitHub Pages is deployed by `.github/workflows/pages.yml` on every push to `main`.

```bash
bun run build
```

## License

Licensed under the [MIT license](./LICENSE).
