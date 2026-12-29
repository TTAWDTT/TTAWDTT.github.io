import fs from "node:fs";
import path from "node:path";

export type ImageMeta = {
  width: number;
  height: number;
  isPortrait: boolean;
  quarterTurn: boolean;
};

const metaCache = new Map<string, ImageMeta | null>();

export function clearImageMetaCache() {
  metaCache.clear();
}

export function getImageMeta(
  publicSrc: string,
  rootDir = process.cwd(),
): ImageMeta | null {
  if (!publicSrc.startsWith("/") || publicSrc.startsWith("//")) {
    return null;
  }

  const cacheKey = `${rootDir}::${publicSrc}`;

  if (metaCache.has(cacheKey)) {
    return metaCache.get(cacheKey) ?? null;
  }

  const publicRoot = path.resolve(rootDir, "public");
  let decodedRel: string;

  try {
    decodedRel = decodeURIComponent(publicSrc.slice(1).split(/[?#]/)[0]);
  } catch {
    metaCache.set(cacheKey, null);

    return null;
  }

  const filePath = path.resolve(publicRoot, decodedRel);

  if (
    filePath !== publicRoot &&
    !filePath.startsWith(`${publicRoot}${path.sep}`)
  ) {
    metaCache.set(cacheKey, null);

    return null;
  }

  if (!fs.existsSync(filePath)) {
    metaCache.set(cacheKey, null);

    return null;
  }

  let result: ImageMeta | null = null;

  try {
    const buffer = fs.readFileSync(filePath);

    result = parseImageBuffer(buffer);
  } catch {
    result = null;
  }

  metaCache.set(cacheKey, result);

  return result;
}

function makeMeta(
  width: number,
  height: number,
  quarterTurn = false,
): ImageMeta | null {
  if (width <= 0 || height <= 0) {
    return null;
  }

  const visualWidth = quarterTurn ? height : width;
  const visualHeight = quarterTurn ? width : height;

  return {
    width: visualWidth,
    height: visualHeight,
    isPortrait: visualHeight / visualWidth > 0.85,
    quarterTurn,
  };
}

function parseImageBuffer(buf: Buffer): ImageMeta | null {
  if (buf.length < 10) {
    return null;
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf.length >= 24 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47
  ) {
    return makeMeta(buf.readUInt32BE(16), buf.readUInt32BE(20));
  }

  // GIF87a / GIF89a
  if (
    buf[0] === 0x47 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x38
  ) {
    return makeMeta(buf.readUInt16LE(6), buf.readUInt16LE(8));
  }

  // WebP: RIFF....WEBP
  if (
    buf.length >= 30 &&
    buf.toString("ascii", 0, 4) === "RIFF" &&
    buf.toString("ascii", 8, 12) === "WEBP"
  ) {
    return parseWebP(buf);
  }

  // JPEG: FF D8
  if (buf[0] === 0xff && buf[1] === 0xd8) {
    return parseJpeg(buf);
  }

  return null;
}

function parseWebP(buf: Buffer): ImageMeta | null {
  const chunk = buf.toString("ascii", 12, 16);

  if (chunk === "VP8X" && buf.length >= 30) {
    const width = 1 + (buf[24] | (buf[25] << 8) | (buf[26] << 16));
    const height = 1 + (buf[27] | (buf[28] << 8) | (buf[29] << 16));

    return makeMeta(width, height);
  }

  if (chunk === "VP8L" && buf.length >= 25 && buf[20] === 0x2f) {
    const bits = buf.readUInt32LE(21);
    const width = (bits & 0x3fff) + 1;
    const height = ((bits >>> 14) & 0x3fff) + 1;

    return makeMeta(width, height);
  }

  if (
    chunk === "VP8 " &&
    buf.length >= 30 &&
    buf[23] === 0x9d &&
    buf[24] === 0x01 &&
    buf[25] === 0x2a
  ) {
    const width = buf.readUInt16LE(26) & 0x3fff;
    const height = buf.readUInt16LE(28) & 0x3fff;

    return makeMeta(width, height);
  }

  return null;
}

function parseJpeg(buf: Buffer): ImageMeta | null {
  let offset = 2;
  let width = 0;
  let height = 0;
  let orientation = 1;

  while (offset + 4 <= buf.length) {
    while (offset < buf.length && buf[offset] === 0xff) {
      offset += 1;
    }

    if (offset >= buf.length) {
      break;
    }

    const marker = buf[offset];

    offset += 1;

    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      continue;
    }

    if (marker === 0xd9 || marker === 0xda) {
      break;
    }

    if (offset + 2 > buf.length) {
      break;
    }

    const segmentLen = buf.readUInt16BE(offset);

    if (segmentLen < 2 || offset + segmentLen > buf.length) {
      break;
    }

    if (marker === 0xe1 && segmentLen >= 10) {
      const exifOrient = readExifOrientation(
        buf.subarray(offset + 2, offset + segmentLen),
      );

      if (exifOrient !== null) {
        orientation = exifOrient;
      }
    } else if (
      (marker >= 0xc0 && marker <= 0xc3) ||
      (marker >= 0xc5 && marker <= 0xc7) ||
      (marker >= 0xc9 && marker <= 0xcb) ||
      (marker >= 0xcd && marker <= 0xcf)
    ) {
      if (offset + 7 <= buf.length) {
        height = buf.readUInt16BE(offset + 3);
        width = buf.readUInt16BE(offset + 5);
      }

      if (orientation !== 1) {
        break;
      }
    }

    offset += segmentLen;
  }

  const quarterTurn = orientation >= 5 && orientation <= 8;

  return makeMeta(width, height, quarterTurn);
}

function readExifOrientation(exif: Buffer): number | null {
  if (exif.length < 14 || exif.toString("ascii", 0, 6) !== "Exif\0\0") {
    return null;
  }

  const tiffOffset = 6;
  const byteOrder = exif.toString("ascii", tiffOffset, tiffOffset + 2);

  if (byteOrder !== "II" && byteOrder !== "MM") {
    return null;
  }

  const littleEndian = byteOrder === "II";
  const readU16 = (pos: number) =>
    pos >= 0 && pos + 2 <= exif.length
      ? littleEndian
        ? exif.readUInt16LE(pos)
        : exif.readUInt16BE(pos)
      : null;
  const readU32 = (pos: number) =>
    pos >= 0 && pos + 4 <= exif.length
      ? littleEndian
        ? exif.readUInt32LE(pos)
        : exif.readUInt32BE(pos)
      : null;

  const ifdRel = readU32(tiffOffset + 4);

  if (ifdRel === null) {
    return null;
  }

  const firstIfdOffset = tiffOffset + ifdRel;
  const entryCount = readU16(firstIfdOffset);

  if (entryCount === null) {
    return null;
  }

  for (let i = 0; i < entryCount; i += 1) {
    const entryOffset = firstIfdOffset + 2 + i * 12;

    if (entryOffset + 12 > exif.length) {
      break;
    }

    const tag = readU16(entryOffset);

    if (tag === 0x0112) {
      return readU16(entryOffset + 8);
    }
  }

  return null;
}
