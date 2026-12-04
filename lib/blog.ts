import fs from "fs";
import path from "path";

import katex from "katex";

import {
  resolveBlogCategory,
  type BlogCategorySummary,
} from "@/lib/blog-categories";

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
  categoryLabel: string;
  dateDisplay: string;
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

const blogDirectory = path.join(process.cwd(), "content", "blog");

export function getBlogSlugs() {
  if (!fs.existsSync(blogDirectory)) {
    return [];
  }

  return fs
    .readdirSync(blogDirectory)
    .filter((fileName) => fileName.toLowerCase().endsWith(".md"))
    .sort((a, b) => a.localeCompare(b, "zh-CN"))
    .map((fileName) => fileName.replace(/\.md$/i, ""));
}

export function getBlogPosts(): BlogPostMeta[] {
  return getBlogSlugs()
    .map((slug) => {
      const { frontmatter, body } = parseFrontmatter(readPost(slug));
      const postDate = getPostDate(slug, frontmatter.date);
      const plainBody = stripTitleHeading(body);
      const stats = estimateReadingStats(plainBody);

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
      };
    })
    .sort((a, b) => {
      const byDate = b.dateIso.localeCompare(a.dateIso);

      if (byDate !== 0) {
        return byDate;
      }

      return a.slug.localeCompare(b.slug, "en");
    });
}

export function getCommandPosts(posts = getBlogPosts()): CommandPostItem[] {
  return posts.map((post) => ({
    slug: post.slug,
    title: post.title,
    categoryLabel: post.category.label,
    dateDisplay: post.dateDisplay,
  }));
}

export function getBlogStats(posts = getBlogPosts()) {
  const totalChars = posts.reduce((sum, post) => sum + post.charCount, 0);

  return {
    postCount: posts.length,
    totalChars,
  };
}

export function getBlogPost(slug: string): BlogPost {
  const posts = getBlogPosts();
  const currentIndex = posts.findIndex((item) => item.slug === slug);
  const meta = currentIndex >= 0 ? posts[currentIndex] : null;

  if (!meta) {
    throw new Error(`Blog post not found: "${slug}"`);
  }

  const { body } = parseFrontmatter(readPost(slug));
  const rendered = markdownToHtml(stripTitleHeading(body));
  const newerPost = currentIndex > 0 ? posts[currentIndex - 1] : null;
  const olderPost =
    currentIndex + 1 < posts.length ? posts[currentIndex + 1] : null;

  return {
    ...meta,
    html: rendered.html,
    toc: rendered.toc,
    prevPost: olderPost
      ? { slug: olderPost.slug, title: olderPost.title }
      : null,
    nextPost: newerPost
      ? { slug: newerPost.slug, title: newerPost.title }
      : null,
  };
}

function readPost(slug: string) {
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

function stripWrappingQuotes(value: string) {
  return value.replace(/^["'](.*)["']$/, "$1").trim();
}

function splitTagText(raw: string) {
  return stripWrappingQuotes(raw)
    .replace(/^\[|\]$/g, "")
    .split(/[,，、]/)
    .map((tag) => stripWrappingQuotes(tag))
    .filter(Boolean);
}

function stripTitleHeading(markdown: string) {
  return markdown
    .trimStart()
    .replace(/^#\s+.+(?:\r?\n|$)/, "")
    .trimStart();
}

function getPostTitle(markdown: string, fallback: string) {
  const heading = markdown.match(/^#\s+(.+)$/m)?.[1]?.trim();

  return heading || fallback.replace(/[-_]/g, " ");
}

function getPostExcerpt(markdown: string) {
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

function unescapeMarkdownPunctuation(value: string) {
  return value.replace(/\\([\\`*{}\[\]()#+\-.!_~<>])/g, "$1");
}

function isSafeImageSrc(src: string) {
  return (
    /^(https?:\/\/|\/(?!\/)|\.{0,2}\/)/i.test(src) &&
    !/[\u0000-\u001f]/.test(src)
  );
}

function readHtmlAttributes(source: string): Record<string, string> {
  const attributes: Record<string, string> = {};
  const attributePattern =
    /\s([a-zA-Z][\w:-]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g;
  let match: RegExpExecArray | null;

  while ((match = attributePattern.exec(source))) {
    attributes[match[1].toLowerCase()] = match[2] ?? match[3] ?? match[4] ?? "";
  }

  return attributes;
}

function renderImage({
  alt = "",
  height,
  src,
  width,
}: {
  alt?: string;
  height?: string;
  src: string;
  width?: string;
}) {
  const trimmedSrc = src.trim();

  if (!isSafeImageSrc(trimmedSrc)) {
    return escapeHtml(src);
  }

  const rotationAttribute = getImageRotationAttribute(trimmedSrc);
  const sizeAttributes = [
    width && /^\d{1,5}$/.test(width) ? ` width="${width}"` : "",
    height && /^\d{1,5}$/.test(height) ? ` height="${height}"` : "",
    rotationAttribute,
  ].join("");

  return `<img src="${escapeHtml(trimmedSrc)}" alt="${escapeHtml(
    alt,
  )}"${sizeAttributes} loading="lazy" decoding="async" />`;
}

function renderBlockImage(source: string) {
  return `<figure class="blog-image">${source}</figure>`;
}

function getImageRotationAttribute(src: string) {
  const orientation = getLocalJpegOrientation(src);

  return orientation && orientation >= 5 && orientation <= 8
    ? ' data-image-rotation="quarter-turn"'
    : "";
}

function getLocalJpegOrientation(src: string) {
  if (!src.startsWith("/") || !/\.jpe?g$/i.test(src)) {
    return null;
  }

  const filePath = path.join(process.cwd(), "public", src.slice(1));

  if (!fs.existsSync(filePath)) {
    return null;
  }

  const buffer = fs.readFileSync(filePath);

  if (buffer.readUInt16BE(0) !== 0xffd8) {
    return null;
  }

  let offset = 2;

  while (offset + 4 < buffer.length) {
    if (buffer[offset] !== 0xff) {
      break;
    }

    const marker = buffer[offset + 1];
    const length = buffer.readUInt16BE(offset + 2);

    if (marker === 0xe1) {
      return readExifOrientation(
        buffer.subarray(offset + 4, offset + 2 + length),
      );
    }

    offset += 2 + length;
  }

  return null;
}

function readExifOrientation(exif: Buffer) {
  if (exif.toString("ascii", 0, 6) !== "Exif\0\0") {
    return null;
  }

  const tiffOffset = 6;
  const byteOrder = exif.toString("ascii", tiffOffset, tiffOffset + 2);
  const littleEndian = byteOrder === "II";
  const readUInt16 = littleEndian
    ? (offset: number) => exif.readUInt16LE(offset)
    : (offset: number) => exif.readUInt16BE(offset);
  const readUInt32 = littleEndian
    ? (offset: number) => exif.readUInt32LE(offset)
    : (offset: number) => exif.readUInt32BE(offset);

  if (byteOrder !== "II" && byteOrder !== "MM") {
    return null;
  }

  const firstIfdOffset = tiffOffset + readUInt32(tiffOffset + 4);
  const entryCount = readUInt16(firstIfdOffset);

  for (let index = 0; index < entryCount; index += 1) {
    const entryOffset = firstIfdOffset + 2 + index * 12;
    const tag = readUInt16(entryOffset);

    if (tag === 0x0112) {
      return readUInt16(entryOffset + 8);
    }
  }

  return null;
}

function renderHtmlImage(source: string) {
  if (!/^<img\b[^>]*\/?>$/i.test(source.trim())) {
    return null;
  }

  const attributes = readHtmlAttributes(source);

  if (!attributes.src) {
    return escapeHtml(source);
  }

  return renderImage({
    alt: attributes.alt,
    height: attributes.height,
    src: attributes.src,
    width: attributes.width,
  });
}

function renderMarkdownImage(source: string) {
  const match = source.match(/^!\[([^\]]*)]\(([^)\s]+)(?:\s+"[^"]*")?\)$/);

  if (!match) {
    return null;
  }

  return renderImage({ alt: match[1], src: match[2] });
}

function buildWikilinkImage(rawTarget: string, rawAlt?: string) {
  const target = rawTarget.trim();
  const encoded = target
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");
  const fallbackAlt = path.posix.basename(target);

  return renderImage({
    alt: (rawAlt || fallbackAlt).trim(),
    src: target.startsWith("/") ? encoded : `/blog-images/${encoded}`,
  });
}

function renderWikilinkImage(source: string) {
  const match = source.match(/^!\[\[([^\]|]+)(?:\|([^\]]+))?]]$/);

  if (!match) {
    return null;
  }

  return buildWikilinkImage(match[1], match[2]);
}

function parseTableRow(line: string) {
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

function parseTableSeparator(line: string, expectedColumns: number) {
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

function renderTable(
  header: string[],
  alignments: Array<string | undefined>,
  rows: string[][],
) {
  const renderCell = (tag: "th" | "td", cell: string, alignment?: string) => {
    const attr = alignment ? ` style="text-align:${alignment}"` : "";

    return `<${tag}${attr}>${formatInline(cell)}</${tag}>`;
  };
  const headerHtml = header
    .map((cell, index) => renderCell("th", cell, alignments[index]))
    .join("");
  const bodyHtml = rows
    .map(
      (row) =>
        `<tr>${header.map((_, index) => renderCell("td", row[index] ?? "", alignments[index])).join("")}</tr>`,
    )
    .join("");

  return `<div class="blog-table-wrap"><table><thead><tr>${headerHtml}</tr></thead><tbody>${bodyHtml}</tbody></table></div>`;
}

function markdownToHtml(markdown: string) {
  const html: string[] = [];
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

  const flushParagraph = () => {
    if (paragraph.length === 0) {
      return;
    }

    html.push(`<p>${formatInline(paragraph.join(" "))}</p>`);
    paragraph.length = 0;
  };

  const flushQuote = () => {
    if (quoteLines.length === 0) {
      return;
    }

    html.push(
      `<blockquote>${quoteLines.map((item) => `<p>${formatInline(item)}</p>`).join("")}</blockquote>`,
    );
    quoteLines.length = 0;
  };

  const flushList = () => {
    if (list.length === 0) {
      return;
    }

    html.push(
      `<${listTag}>${list
        .map((item) => `<li>${formatInline(item)}</li>`)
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
    html.push(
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
      html.push(renderMath(compactFormula, true));
    }

    mathDelimiter = "";
    mathLines = [];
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
      html.push(renderMath(inlineDisplayMath[1], true));
      continue;
    }

    if (!trimmedLine) {
      flushBlocks();
      continue;
    }

    const blockImage =
      renderHtmlImage(trimmedLine) ??
      renderMarkdownImage(trimmedLine) ??
      renderWikilinkImage(trimmedLine);

    if (blockImage) {
      flushBlocks();
      html.push(renderBlockImage(blockImage));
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

      html.push(
        `<h${level} id="${id}">${formatInline(heading[2])}</h${level}>`,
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
      html.push("<hr />");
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

        html.push(renderTable(header, alignments, rows));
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

  return {
    html: html.join("\n"),
    toc,
  };
}

function formatInline(text: string) {
  const codeSpans: string[] = [];
  const mathSpans: string[] = [];
  const imageSpans: string[] = [];
  const textWithPlaceholders = unescapeMarkdownPunctuation(text)
    .replace(/`([^`]+)`/g, (_, code) => {
      codeSpans.push(`<code>${escapeHtml(code)}</code>`);

      return `@@CODE${codeSpans.length - 1}@@`;
    })
    .replace(/!\[\[([^\]|]+)(?:\|([^\]]+))?]]/g, (_, src, alt) => {
      imageSpans.push(buildWikilinkImage(src, alt));

      return `@@IMG${imageSpans.length - 1}@@`;
    })
    .replace(/\$\$([^$\n]+?)\$\$/g, (_, formula) => {
      mathSpans.push(renderMath(formula, true));

      return `@@MATH${mathSpans.length - 1}@@`;
    })
    .replace(/\\\[([\s\S]+?)\\\]/g, (_, formula) => {
      mathSpans.push(renderMath(formula, true));

      return `@@MATH${mathSpans.length - 1}@@`;
    })
    .replace(/\\\((.+?)\\\)/g, (_, formula) => {
      mathSpans.push(renderMath(formula, false));

      return `@@MATH${mathSpans.length - 1}@@`;
    })
    .replace(/(^|[^\\$])\$([^$\n]+?)\$/g, (_, prefix, formula) => {
      mathSpans.push(renderMath(formula, false));

      return `${prefix}@@MATH${mathSpans.length - 1}@@`;
    });

  return escapeHtml(textWithPlaceholders)
    .replace(
      /!\[([^\]]*)]\(([^)\s]+)(?:\s+&quot;[^&]*&quot;)?\)/g,
      (_, alt, src) => renderImage({ alt, src }),
    )
    .replace(
      /\[([^\]]+)]\(([^)]+)\)/g,
      (_, label, href) =>
        `<a href="${href}"${/^https?:\/\//i.test(href) ? ' rel="noopener noreferrer" target="_blank"' : ""}>${label}</a>`,
    )
    .replace(/&lt;u&gt;(.+?)&lt;\/u&gt;/g, "<u>$1</u>")
    .replace(/\*\*\*([^*]+)\*\*\*/g, "<strong><em>$1</em></strong>")
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/\*([^*]+)\*/g, "<em>$1</em>")
    .replace(
      /@@IMG(\d+)@@/g,
      (_, imageIndex) => imageSpans[Number(imageIndex)] || "",
    )
    .replace(
      /@@CODE(\d+)@@/g,
      (_, codeIndex) => codeSpans[Number(codeIndex)] || "",
    )
    .replace(
      /@@MATH(\d+)@@/g,
      (_, mathIndex) => mathSpans[Number(mathIndex)] || "",
    );
}

function renderMath(formula: string, displayMode: boolean) {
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

function plainInlineText(text: string) {
  return unescapeMarkdownPunctuation(text)
    .replace(/!\[([^\]]*)]\([^)]+\)/g, "$1")
    .replace(/\[([^\]]+)]\([^)]+\)/g, "$1")
    .replace(/[`*_~<>]/g, "")
    .trim();
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function escapeAttribute(value: string) {
  return escapeHtml(value).replace(/\s+/g, "%20");
}
