import fs from "node:fs";
import path from "node:path";

import katex from "katex";

import {
  resolveBlogCategory,
  type BlogCategoryKey,
  type BlogCategorySummary,
} from "./blog-categories.ts";
import { getImageMeta } from "./image-meta.ts";

export type BlogHeading = {
  id: string;
  level: 2 | 3;
  text: string;
};

export type BlogPostLink = {
  slug: string;
  title: string;
};

export type CommandPostItem = {
  slug: string;
  title: string;
  categoryKey: BlogCategoryKey;
  categoryLabel: string;
  dateDisplay: string;
  tags: string[];
};

export type BlogPostMeta = {
  slug: string;
  title: string;
  excerpt: string;
  category: BlogCategorySummary;
  dateIso: string;
  dateDisplay: string;
  year: string;
  readingMinutes: number;
  charCount: number;
  tags: string[];
  source?: string;
};

export type BlogPost = BlogPostMeta & {
  html: string;
  toc: BlogHeading[];
  hasMath: boolean;
  prevPost: BlogPostLink | null;
  nextPost: BlogPostLink | null;
};

type Frontmatter = {
  title?: string;
  date?: string;
  category?: string;
  source?: string;
  tags: string[];
};

type BlockEntry =
  | { kind: "html"; html: string }
  | {
      kind: "image";
      src: string;
      alt: string;
      explicitWidth?: string;
      explicitHeight?: string;
      isPortrait: boolean;
      portraitPair: boolean;
    };

const blogDirectory = path.join(process.cwd(), "content", "blog");

export function getBlogSlugs(): string[] {
  if (!fs.existsSync(blogDirectory)) {
    return [];
  }

  return fs
    .readdirSync(blogDirectory)
    .filter((fileName) => fileName.toLowerCase().endsWith(".md"))
    .sort((a, b) => a.localeCompare(b, "zh-CN"))
    .map((fileName) => fileName.replace(/\.md$/i, ""));
}

/**
 * Single-pass O(N) loader for the static site generator.
 * Reads every Markdown file once, renders HTML + KaTeX + TOC + image metadata once,
 * and wires prevPost / nextPost in sorted reverse-chronological order.
 */
export function loadAllBlogPosts(): BlogPost[] {
  const slugs = getBlogSlugs();

  const rawEntries = slugs.map((slug) => {
    const raw = readPost(slug);
    const { frontmatter, body } = parseFrontmatter(raw);
    const postDate = getPostDate(slug, frontmatter.date);
    const plainBody = stripTitleHeading(body);
    const stats = estimateReadingStats(plainBody);
    const rendered = markdownToHtml(plainBody);

    return {
      slug,
      title: frontmatter.title || getPostTitle(body, slug),
      excerpt: getPostExcerpt(plainBody),
      category: resolveBlogCategory(frontmatter.category, frontmatter.tags),
      dateIso: postDate.iso,
      dateDisplay: postDate.display,
      year: postDate.year,
      readingMinutes: stats.readingMinutes,
      charCount: stats.charCount,
      tags: frontmatter.tags,
      ...(frontmatter.source ? { source: frontmatter.source } : {}),
      html: rendered.html,
      toc: rendered.toc,
      hasMath: rendered.hasMath,
    };
  });

  rawEntries.sort((a, b) => {
    const byDate = b.dateIso.localeCompare(a.dateIso);

    if (byDate !== 0) {
      return byDate;
    }

    return a.slug.localeCompare(b.slug, "en");
  });

  return rawEntries.map((entry, index) => {
    const newerPost = index > 0 ? rawEntries[index - 1] : null;
    const olderPost =
      index + 1 < rawEntries.length ? rawEntries[index + 1] : null;

    return {
      ...entry,
      prevPost: olderPost
        ? { slug: olderPost.slug, title: olderPost.title }
        : null,
      nextPost: newerPost
        ? { slug: newerPost.slug, title: newerPost.title }
        : null,
    };
  });
}

export function getCommandPosts(posts: readonly BlogPostMeta[]): CommandPostItem[] {
  return posts.map((post) => ({
    slug: post.slug,
    title: post.title,
    categoryKey: post.category.key,
    categoryLabel: post.category.label,
    dateDisplay: post.dateDisplay,
    tags: post.tags,
  }));
}

export function isHumanCaption(alt: string): boolean {
  const trimmed = alt.trim();

  if (!trimmed) {
    return false;
  }

  if (/\.(png|jpe?g|webp|gif|avif|svg)$/i.test(trimmed)) {
    return false;
  }

  if (/^[0-9a-f]{16,}(?:[._-][0-9a-z]+)*$/i.test(trimmed)) {
    return false;
  }

  if (
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i.test(
      trimmed,
    )
  ) {
    return false;
  }

  if (
    /^(?:img|image|photo|pic|fig|figure|screenshot)[_\-\s]?\d+$/i.test(trimmed)
  ) {
    return false;
  }

  if (/^\d{4,}$/.test(trimmed)) {
    return false;
  }

  return true;
}

function readPost(slug: string): string {
  const safeSlug = slug.replace(/[\\/]/g, "");
  const filePath = path.join(blogDirectory, `${safeSlug}.md`);

  try {
    return fs.readFileSync(filePath, "utf8");
  } catch (error) {
    throw new Error(`Failed to read blog post "${slug}": ${String(error)}`);
  }
}

function parseFrontmatter(markdown: string): {
  frontmatter: Frontmatter;
  body: string;
} {
  const normalized = markdown.replace(/^\uFEFF/, "");
  const match = normalized.match(
    /^---\s*\r?\n([\s\S]*?)\r?\n---\s*(?:\r?\n|$)/,
  );

  if (!match) {
    return { frontmatter: { tags: [] }, body: normalized };
  }

  const fields: Record<string, string> = {};
  const tagValues: string[] = [];
  let activeListKey = "";

  for (const rawLine of match[1].split(/\r?\n/)) {
    const listItem = rawLine.match(/^\s*-\s+(.*)$/);

    if (listItem && activeListKey === "tags") {
      tagValues.push(...splitTagText(listItem[1]));
      continue;
    }

    const field = rawLine.match(/^([A-Za-z][\w-]*)\s*:\s*(.*)$/);

    if (!field) {
      activeListKey = "";
      continue;
    }

    const key = field[1].toLowerCase();
    const value = stripWrappingQuotes(field[2].trim());

    activeListKey = key;

    if (key === "tags") {
      if (value) {
        tagValues.push(...splitTagText(value));
      }

      continue;
    }

    if (value) {
      fields[key] = value;
    }
  }

  return {
    frontmatter: {
      title: fields.title,
      date: fields.date || fields.time,
      category: fields.category,
      source: fields.source,
      tags: Array.from(new Set(tagValues)),
    },
    body: normalized.slice(match[0].length),
  };
}

function stripWrappingQuotes(value: string): string {
  return value.replace(/^["'](.*)["']$/, "$1").trim();
}

function splitTagText(raw: string): string[] {
  return stripWrappingQuotes(raw)
    .replace(/^\[|\]$/g, "")
    .split(/[,，、]/)
    .map((tag) => stripWrappingQuotes(tag))
    .filter(Boolean);
}

function stripTitleHeading(markdown: string): string {
  return markdown
    .trimStart()
    .replace(/^#\s+.+(?:\r?\n|$)/, "")
    .trimStart();
}

function getPostTitle(markdown: string, fallback: string): string {
  const heading = markdown.match(/^#\s+(.+)$/m)?.[1]?.trim();

  return heading || fallback.replace(/[-_]/g, " ");
}

function getPostExcerpt(markdown: string): string {
  const plainText = markdown
    .replace(/```[\s\S]*?```/g, "")
    .replace(/\$\$[\s\S]*?\$\$/g, "")
    .replace(/!\[\[[^\]]+]]/g, "")
    .replace(/!\[[^\]]*]\([^)]+\)/g, "")
    .replace(/<img\b[^>]*>/gi, "")
    .replace(/\[([^\]]+)]\([^)]+\)/g, "$1")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(
      (line) =>
        Boolean(line) &&
        !line.startsWith("#") &&
        !line.startsWith("|") &&
        !/^[-*_]{3,}$/.test(line) &&
        !/^原文[:：]\s*https?:\/\/\S+$/i.test(line),
    )
    .map((line) =>
      plainInlineText(
        line
          .replace(/^>\s?/, "")
          .replace(/^[-*]\s+/, "")
          .replace(/^\d+\.\s+/, ""),
      ),
    )
    .find(Boolean);

  if (!plainText) {
    return "";
  }

  return plainText.length > 130 ? `${plainText.slice(0, 128)}…` : plainText;
}

function estimateReadingStats(markdown: string) {
  const cleaned = markdown
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/\$\$[\s\S]*?\$\$/g, " ")
    .replace(/\$[^$\n]+\$/g, " ")
    .replace(/!\[\[[^\]]+]]/g, " ")
    .replace(/!\[[^\]]*]\([^)]+\)/g, " ")
    .replace(/\[([^\]]+)]\([^)]+\)/g, "$1")
    .replace(/[#>*_`~|-]/g, " ");
  const cjkChars = (cleaned.match(/[\u4e00-\u9fff]/g) || []).length;
  const latinWords = (cleaned.match(/[A-Za-z0-9_]+/g) || []).length;
  const charCount = cjkChars + latinWords;
  const readingMinutes = Math.max(
    1,
    Math.ceil(cjkChars / 380 + latinWords / 220),
  );

  return { charCount, readingMinutes };
}

function getPostDate(slug: string, explicitDate?: string) {
  const dateMatch = explicitDate?.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);

  if (dateMatch) {
    return formatPostDate(
      Number(dateMatch[1]),
      Number(dateMatch[2]),
      Number(dateMatch[3]),
    );
  }

  const slugDate = slug.match(/^(\d{1,2})-(\d{1,2})(?:_\d+)?$/);

  if (slugDate) {
    return formatPostDate(2026, Number(slugDate[1]), Number(slugDate[2]));
  }

  const filePath = path.join(blogDirectory, `${slug}.md`);
  const modifiedAt = fs.statSync(filePath).mtime;

  return formatPostDate(
    modifiedAt.getFullYear(),
    modifiedAt.getMonth() + 1,
    modifiedAt.getDate(),
  );
}

function formatPostDate(yearNum: number, monthNum: number, dayNum: number) {
  const year = String(yearNum);
  const month = String(monthNum).padStart(2, "0");
  const day = String(dayNum).padStart(2, "0");

  return {
    iso: `${year}-${month}-${day}`,
    display: `${year}.${month}.${day}`,
    year,
  };
}

function unescapeMarkdownPunctuation(value: string): string {
  return value.replace(/\\([\\`*{}\[\]()#+\-.!_~<>])/g, "$1");
}

function isSafeImageSrc(src: string): boolean {
  return (
    /^(https?:\/\/|\/(?!\/)|\.{0,2}\/)/i.test(src) &&
    !/[\u0000-\u001f]/.test(src)
  );
}

function isSafeHref(href: string): boolean {
  const trimmed = href.trim();

  if (!trimmed || /[\u0000-\u001f]/.test(trimmed)) {
    return false;
  }

  return /^(https?:\/\/|mailto:|\/(?!\/)|\.{0,2}\/|#)/i.test(trimmed);
}

function readHtmlAttributes(source: string): Record<string, string> {
  const attributes: Record<string, string> = {};
  const attributePattern =
    /\s([a-zA-Z][\w:-]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g;
  let match: RegExpExecArray | null;

  while ((match = attributePattern.exec(source))) {
    attributes[match[1].toLowerCase()] =
      match[2] ?? match[3] ?? match[4] ?? "";
  }

  return attributes;
}

type ParsedImageRef = {
  src: string;
  alt: string;
  width?: string;
  height?: string;
};

function parseHtmlImage(source: string): ParsedImageRef | null {
  if (!/^<img\b[^>]*\/?>$/i.test(source.trim())) {
    return null;
  }

  const attributes = readHtmlAttributes(source);

  if (!attributes.src) {
    return null;
  }

  return {
    alt: attributes.alt ?? "",
    height: attributes.height,
    src: attributes.src,
    width: attributes.width,
  };
}

function parseMarkdownImage(source: string): ParsedImageRef | null {
  const match = source.match(/^!\[([^\]]*)]\(([^)\s]+)(?:\s+"[^"]*")?\)$/);

  if (!match) {
    return null;
  }

  return { alt: match[1], src: match[2] };
}

function parseWikilinkImage(source: string): ParsedImageRef | null {
  const match = source.match(/^!\[\[([^\]|]+)(?:\|([^\]]+))?]]$/);

  if (!match) {
    return null;
  }

  return resolveWikilinkRef(match[1], match[2]);
}

function resolveWikilinkRef(rawTarget: string, rawAlt?: string): ParsedImageRef {
  const target = rawTarget.trim();
  const encoded = target
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");
  const fallbackAlt = path.posix.basename(target);

  return {
    alt: (rawAlt || fallbackAlt).trim(),
    src: target.startsWith("/") ? encoded : `/blog-images/${encoded}`,
  };
}

function renderImgTag({
  alt = "",
  height,
  portrait = false,
  portraitPair = false,
  src,
  width,
}: {
  alt?: string;
  height?: string;
  portrait?: boolean;
  portraitPair?: boolean;
  src: string;
  width?: string;
}): string {
  const trimmedSrc = src.trim();

  if (!isSafeImageSrc(trimmedSrc)) {
    return escapeHtml(src);
  }

  const meta = getImageMeta(trimmedSrc);
  const resolvedWidth =
    width && /^\d{1,5}$/.test(width) ? width : meta ? String(meta.width) : "";
  const resolvedHeight =
    height && /^\d{1,5}$/.test(height)
      ? height
      : meta
        ? String(meta.height)
        : "";
  const isPortrait = portrait || Boolean(meta?.isPortrait);

  const attrs = [
    `src="${escapeHtml(trimmedSrc)}"`,
    `alt="${escapeHtml(alt)}"`,
    resolvedWidth ? `width="${resolvedWidth}"` : "",
    resolvedHeight ? `height="${resolvedHeight}"` : "",
    isPortrait ? 'data-portrait="true"' : "",
    isPortrait && portraitPair ? 'data-portrait-pair="true"' : "",
    'loading="lazy"',
    'decoding="async"',
  ]
    .filter(Boolean)
    .join(" ");

  return `<img ${attrs} />`;
}

function renderBlockFigure(entry: Extract<BlockEntry, { kind: "image" }>): string {
  const imgTag = renderImgTag({
    alt: entry.alt,
    height: entry.explicitHeight,
    portrait: entry.isPortrait,
    portraitPair: entry.portraitPair,
    src: entry.src,
    width: entry.explicitWidth,
  });
  const caption = isHumanCaption(entry.alt)
    ? `<figcaption class="blog-image__caption">${escapeHtml(entry.alt.trim())}</figcaption>`
    : "";

  // Exact <figure class="blog-image"> wrapper preserved for verify_export.py contract.
  return `<figure class="blog-image">${imgTag}${caption}</figure>`;
}

function parseTableRow(line: string): string[] | null {
  const trimmed = line.trim();

  if (!trimmed.includes("|")) {
    return null;
  }

  let content = trimmed.replace(/^\|/, "");

  if (content.endsWith("|") && !content.endsWith("\\|")) {
    content = content.slice(0, -1);
  }

  const cells: string[] = [];
  let cell = "";

  for (let index = 0; index < content.length; index += 1) {
    const character = content[index];

    if (character === "\\" && content[index + 1] === "|") {
      cell += "|";
      index += 1;
    } else if (character === "|") {
      cells.push(cell.trim());
      cell = "";
    } else {
      cell += character;
    }
  }

  cells.push(cell.trim());

  return cells;
}

function parseTableSeparator(
  line: string,
  expectedColumns: number,
): Array<string | undefined> | null {
  const cells = parseTableRow(line);

  if (
    !cells ||
    cells.length !== expectedColumns ||
    !cells.every((cell) => /^:?-{1,}:?$/.test(cell))
  ) {
    return null;
  }

  return cells.map((cell) => {
    if (/^:-+:$/.test(cell)) return "center";
    if (/^-+:$/.test(cell)) return "right";
    if (/^:-+$/.test(cell)) return "left";

    return undefined;
  });
}

function markdownToHtml(markdown: string): {
  html: string;
  toc: BlogHeading[];
  hasMath: boolean;
} {
  const blocks: BlockEntry[] = [];
  const toc: BlogHeading[] = [];
  const paragraph: string[] = [];
  const quoteLines: string[] = [];
  const list: string[] = [];
  let listTag: "ol" | "ul" = "ul";
  let codeLanguage = "";
  let codeLines: string[] = [];
  let mathDelimiter = "";
  let mathLines: string[] = [];
  let headingIndex = 0;
  let hasMath = false;

  const renderMathTracked = (formula: string, displayMode: boolean) => {
    hasMath = true;

    return renderMath(formula, displayMode);
  };

  const formatInlineTracked = (text: string) =>
    formatInline(text, renderMathTracked);

  const pushHtml = (value: string) => {
    blocks.push({ kind: "html", html: value });
  };

  const flushParagraph = () => {
    if (paragraph.length === 0) {
      return;
    }

    pushHtml(`<p>${formatInlineTracked(paragraph.join(" "))}</p>`);
    paragraph.length = 0;
  };

  const flushQuote = () => {
    if (quoteLines.length === 0) {
      return;
    }

    pushHtml(
      `<blockquote>${quoteLines.map((item) => `<p>${formatInlineTracked(item)}</p>`).join("")}</blockquote>`,
    );
    quoteLines.length = 0;
  };

  const flushList = () => {
    if (list.length === 0) {
      return;
    }

    pushHtml(
      `<${listTag}>${list
        .map((item) => `<li>${formatInlineTracked(item)}</li>`)
        .join("")}</${listTag}>`,
    );
    list.length = 0;
    listTag = "ul";
  };

  const flushBlocks = () => {
    flushParagraph();
    flushQuote();
    flushList();
  };

  const flushCode = () => {
    pushHtml(
      `<pre><code class="language-${escapeAttribute(codeLanguage)}">${escapeHtml(
        codeLines.join("\n"),
      )}</code></pre>`,
    );
    codeLanguage = "";
    codeLines = [];
  };

  const flushMath = () => {
    const compactFormula = mathLines
      .map((item) => item.trim())
      .filter(Boolean)
      .join("\n");

    if (compactFormula) {
      pushHtml(renderMathTracked(compactFormula, true));
    }

    mathDelimiter = "";
    mathLines = [];
  };

  const renderTable = (
    header: string[],
    alignments: Array<string | undefined>,
    rows: string[][],
  ) => {
    const renderCell = (tag: "th" | "td", cell: string, alignment?: string) => {
      const attr = alignment ? ` style="text-align:${alignment}"` : "";

      return `<${tag}${attr}>${formatInlineTracked(cell)}</${tag}>`;
    };
    const headerHtml = header
      .map((cell, index) => renderCell("th", cell, alignments[index]))
      .join("");
    const bodyHtml = rows
      .map(
        (row) =>
          `<tr>${header
            .map((_, index) =>
              renderCell("td", row[index] ?? "", alignments[index]),
            )
            .join("")}</tr>`,
      )
      .join("");

    return `<div class="blog-table-wrap"><table><thead><tr>${headerHtml}</tr></thead><tbody>${bodyHtml}</tbody></table></div>`;
  };

  const lines = markdown.replace(/\r\n/g, "\n").split("\n");

  for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
    const rawLine = lines[lineIndex];
    const line = rawLine.trimEnd();

    if (mathDelimiter) {
      if (line.trim() === mathDelimiter) {
        flushMath();
      } else {
        mathLines.push(rawLine);
      }

      continue;
    }

    if (codeLanguage) {
      if (line.startsWith("```")) {
        flushCode();
      } else {
        codeLines.push(rawLine);
      }

      continue;
    }

    const trimmedLine = line.trim();

    if (line.startsWith("```")) {
      flushBlocks();
      codeLanguage = line.slice(3).trim() || "text";
      codeLines = [];
      continue;
    }

    if (trimmedLine === "$$" || trimmedLine === "\\[") {
      flushBlocks();
      mathDelimiter = trimmedLine === "$$" ? "$$" : "\\]";
      mathLines = [];
      continue;
    }

    const inlineDisplayMath =
      trimmedLine.match(/^\$\$([^$]+)\$\$$/) ??
      trimmedLine.match(/^\\\[([\s\S]+)\\\]$/);

    if (inlineDisplayMath) {
      flushBlocks();
      pushHtml(renderMathTracked(inlineDisplayMath[1], true));
      continue;
    }

    if (!trimmedLine) {
      flushBlocks();
      continue;
    }

    const blockImageRef =
      parseHtmlImage(trimmedLine) ??
      parseMarkdownImage(trimmedLine) ??
      parseWikilinkImage(trimmedLine);

    if (blockImageRef) {
      flushBlocks();
      const meta = getImageMeta(blockImageRef.src.trim());
      const explicitW = Number(blockImageRef.width);
      const explicitH = Number(blockImageRef.height);
      const isPortrait = meta
        ? meta.isPortrait
        : explicitW > 0 && explicitH > 0
          ? explicitH / explicitW > 0.85
          : false;

      blocks.push({
        kind: "image",
        src: blockImageRef.src,
        alt: blockImageRef.alt,
        explicitWidth: blockImageRef.width,
        explicitHeight: blockImageRef.height,
        isPortrait,
        portraitPair: false,
      });
      continue;
    }

    const heading = line.match(/^(#{1,4})\s+(.+)$/);

    if (heading) {
      flushBlocks();
      const level = heading[1].length;
      const headingText = plainInlineText(heading[2]);

      if (!headingText) {
        continue;
      }

      const id = `heading-${++headingIndex}`;

      if (level === 2 || level === 3) {
        toc.push({ id, level, text: headingText });
      }

      pushHtml(
        `<h${level} id="${id}">${formatInlineTracked(heading[2])}</h${level}>`,
      );
      continue;
    }

    if (/^#{1,4}\s*$/.test(trimmedLine)) {
      flushBlocks();
      continue;
    }

    const horizontalRule = trimmedLine.match(/^(\*\s*){3,}$|^(-\s*){3,}$/);

    if (horizontalRule) {
      flushBlocks();
      pushHtml("<hr />");
      continue;
    }

    const nextLine = lines[lineIndex + 1];

    if (nextLine && line.includes("|")) {
      const header = parseTableRow(line);
      const alignments = header
        ? parseTableSeparator(nextLine, header.length)
        : null;

      if (header && alignments) {
        flushBlocks();
        const rows: string[][] = [];

        lineIndex += 1;

        while (lineIndex + 1 < lines.length) {
          const candidate = lines[lineIndex + 1];

          if (!candidate.trim()) {
            break;
          }

          const row = parseTableRow(candidate);

          if (!row) {
            break;
          }

          rows.push(row);
          lineIndex += 1;
        }

        pushHtml(renderTable(header, alignments, rows));
        continue;
      }
    }

    const unorderedItem = line.match(/^[-*]\s+(.+)$/);
    const orderedItem = line.match(/^\d+\.\s+(.+)$/);

    if (unorderedItem || orderedItem) {
      flushParagraph();
      flushQuote();
      const nextTag = orderedItem ? "ol" : "ul";

      if (list.length > 0 && listTag !== nextTag) {
        flushList();
      }

      listTag = nextTag;
      list.push((unorderedItem || orderedItem)?.[1] || "");
      continue;
    }

    const quote = line.match(/^>\s?(.+)$/);

    if (quote) {
      flushParagraph();
      flushList();
      quoteLines.push(quote[1]);
      continue;
    }

    flushQuote();
    flushList();
    paragraph.push(trimmedLine);
  }

  if (codeLanguage) {
    flushCode();
  }

  if (mathDelimiter) {
    flushMath();
  }

  flushBlocks();

  // Pair contiguous adjacent portrait <figure class="blog-image"> runs at build time
  // so paired portraits render side-by-side before JS executes (CLS = 0).
  let portraitRun: Array<Extract<BlockEntry, { kind: "image" }>> = [];
  const flushPortraitRun = () => {
    for (let i = 0; i + 1 < portraitRun.length; i += 2) {
      portraitRun[i].portraitPair = true;
      portraitRun[i + 1].portraitPair = true;
    }

    portraitRun = [];
  };

  for (const block of blocks) {
    if (block.kind === "image" && block.isPortrait) {
      portraitRun.push(block);
    } else {
      flushPortraitRun();
    }
  }

  flushPortraitRun();

  const html = blocks
    .map((block) =>
      block.kind === "image" ? renderBlockFigure(block) : block.html,
    )
    .join("\n");

  return {
    html,
    toc,
    hasMath,
  };
}

function formatInline(
  text: string,
  renderMathFn: (formula: string, displayMode: boolean) => string,
): string {
  const codeSpans: string[] = [];
  const mathSpans: string[] = [];
  const imageSpans: string[] = [];
  const textWithPlaceholders = unescapeMarkdownPunctuation(text)
    .replace(/`([^`]+)`/g, (_, code: string) => {
      codeSpans.push(`<code>${escapeHtml(code)}</code>`);

      return `@@CODE${codeSpans.length - 1}@@`;
    })
    .replace(/!\[\[([^\]|]+)(?:\|([^\]]+))?]]/g, (_, src: string, alt?: string) => {
      const ref = resolveWikilinkRef(src, alt);

      imageSpans.push(renderImgTag({ alt: ref.alt, src: ref.src }));

      return `@@IMG${imageSpans.length - 1}@@`;
    })
    .replace(/\$\$([^$\n]+?)\$\$/g, (_, formula: string) => {
      mathSpans.push(renderMathFn(formula, true));

      return `@@MATH${mathSpans.length - 1}@@`;
    })
    .replace(/\\\[([\s\S]+?)\\\]/g, (_, formula: string) => {
      mathSpans.push(renderMathFn(formula, true));

      return `@@MATH${mathSpans.length - 1}@@`;
    })
    .replace(/\\\((.+?)\\\)/g, (_, formula: string) => {
      mathSpans.push(renderMathFn(formula, false));

      return `@@MATH${mathSpans.length - 1}@@`;
    })
    .replace(/(^|[^\\$])\$([^$\n]+?)\$/g, (_, prefix: string, formula: string) => {
      mathSpans.push(renderMathFn(formula, false));

      return `${prefix}@@MATH${mathSpans.length - 1}@@`;
    });

  return escapeHtml(textWithPlaceholders)
    .replace(
      /!\[([^\]]*)]\(([^)\s]+)(?:\s+&quot;[^&]*&quot;)?\)/g,
      (_, alt: string, src: string) => renderImgTag({ alt, src }),
    )
    .replace(/\[([^\]]+)]\(([^)]+)\)/g, (_, label: string, href: string) => {
      const cleanHref = href.trim();

      if (!isSafeHref(cleanHref)) {
        return label;
      }

      const external = /^https?:\/\//i.test(cleanHref)
        ? ' rel="noopener noreferrer" target="_blank"'
        : "";

      return `<a href="${cleanHref}"${external}>${label}</a>`;
    })
    .replace(/&lt;u&gt;(.+?)&lt;\/u&gt;/g, "<u>$1</u>")
    .replace(/\*\*\*([^*]+)\*\*\*/g, "<strong><em>$1</em></strong>")
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/\*([^*]+)\*/g, "<em>$1</em>")
    .replace(
      /@@IMG(\d+)@@/g,
      (_, imageIndex: string) => imageSpans[Number(imageIndex)] || "",
    )
    .replace(
      /@@CODE(\d+)@@/g,
      (_, codeIndex: string) => codeSpans[Number(codeIndex)] || "",
    )
    .replace(
      /@@MATH(\d+)@@/g,
      (_, mathIndex: string) => mathSpans[Number(mathIndex)] || "",
    );
}

function renderMath(formula: string, displayMode: boolean): string {
  try {
    return katex.renderToString(formula.trim(), {
      displayMode,
      output: "htmlAndMathml",
      strict: false,
      throwOnError: false,
      trust: false,
    });
  } catch {
    const tag = displayMode ? "div" : "span";

    return `<${tag} class="math-fallback">${escapeHtml(formula)}</${tag}>`;
  }
}

function plainInlineText(text: string): string {
  return unescapeMarkdownPunctuation(text)
    .replace(/!\[([^\]]*)]\([^)]+\)/g, "$1")
    .replace(/\[([^\]]+)]\([^)]+\)/g, "$1")
    .replace(/[`*_~<>]/g, "")
    .trim();
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function escapeAttribute(value: string): string {
  return escapeHtml(value).replace(/\s+/g, "%20");
}
