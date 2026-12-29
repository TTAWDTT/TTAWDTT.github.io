import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, "..");
const BUILD_SCRIPT = path.join(__dirname, "build.mjs");
const OUT_DIR = path.join(ROOT, "out");

function runFreshDevBuild() {
  const startTime = performance.now();

  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [BUILD_SCRIPT, "--dev", "--silent"], {
      cwd: ROOT,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stderr = "";

    child.stderr.on("data", (chunk) => {
      stderr += String(chunk);
    });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) {
        resolve({ elapsedMs: performance.now() - startTime });
      } else {
        reject(new Error(stderr.trim() || `build.mjs exited with code ${code}`));
      }
    });
  });
}
const HOST = "127.0.0.1";
const portArg = process.argv.find((a) => a.startsWith("--port="));
const PORT = portArg ? Number(portArg.slice(7)) : 3000;

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".ttf": "font/ttf",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".csv": "text/csv; charset=utf-8",
};

const sseClients = new Set();

function resolveOutFile(urlPath) {
  let decoded;

  try {
    decoded = decodeURIComponent(urlPath);
  } catch {
    return null;
  }

  const normalized = decoded.replace(/^\/+/, "");
  const base = path.resolve(OUT_DIR, normalized);

  if (base !== OUT_DIR && !base.startsWith(`${OUT_DIR}${path.sep}`)) {
    return null;
  }

  if (decoded === "/") {
    return { file: path.join(OUT_DIR, "index.html") };
  }

  if (fs.existsSync(base)) {
    const stat = fs.statSync(base);

    if (stat.isFile()) {
      return { file: base };
    }

    if (stat.isDirectory()) {
      const idx = path.join(base, "index.html");

      if (fs.existsSync(idx)) {
        if (!decoded.endsWith("/")) {
          return { redirect: `${decoded}/` };
        }

        return { file: idx };
      }
    }
  }

  const cleanHtml = path.resolve(OUT_DIR, `${normalized.replace(/\/+$/, "")}.html`);

  if (
    cleanHtml.startsWith(`${OUT_DIR}${path.sep}`) &&
    fs.existsSync(cleanHtml) &&
    fs.statSync(cleanHtml).isFile()
  ) {
    return { file: cleanHtml };
  }

  return null;
}

function sendFile(req, res, filePath, statusCode = 200) {
  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || "application/octet-stream";
  const stat = fs.statSync(filePath);
  const range = req.headers.range;

  if (range && statusCode === 200) {
    const match = range.match(/^bytes=(\d*)-(\d*)$/);

    if (match) {
      const start = match[1] ? Number(match[1]) : 0;
      const end = match[2] ? Math.min(Number(match[2]), stat.size - 1) : stat.size - 1;

      if (start <= end && start < stat.size) {
        res.writeHead(206, {
          "Content-Type": contentType,
          "Content-Range": `bytes ${start}-${end}/${stat.size}`,
          "Accept-Ranges": "bytes",
          "Content-Length": end - start + 1,
          "Cache-Control": "no-cache",
        });

        if (req.method === "HEAD") {
          res.end();
        } else {
          fs.createReadStream(filePath, { start, end }).pipe(res);
        }

        return;
      }
    }
  }

  res.writeHead(statusCode, {
    "Content-Type": contentType,
    "Content-Length": stat.size,
    "Accept-Ranges": "bytes",
    "Cache-Control": "no-cache",
  });

  if (req.method === "HEAD") {
    res.end();
  } else {
    fs.createReadStream(filePath).pipe(res);
  }
}

await runFreshDevBuild();

const server = http.createServer((req, res) => {
  const url = new URL(req.url || "/", `http://${HOST}:${PORT}`);

  if (url.pathname === "/__dev_reload") {
    res.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
    });
    res.write(": connected\n\n");
    sseClients.add(res);
    req.on("close", () => sseClients.delete(res));

    return;
  }

  const resolved = resolveOutFile(url.pathname);

  if (resolved?.redirect) {
    res.writeHead(301, { Location: `${resolved.redirect}${url.search}` });
    res.end();

    return;
  }

  if (resolved?.file) {
    sendFile(req, res, resolved.file, 200);

    return;
  }

  const notFound = path.join(OUT_DIR, "404.html");

  if (fs.existsSync(notFound)) {
    sendFile(req, res, notFound, 404);
  } else {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("404 Not Found");
  }
});

let rebuildTimer = 0;
let building = false;
let pendingRebuild = false;

async function triggerRebuild(reason) {
  if (building) {
    pendingRebuild = true;

    return;
  }

  building = true;

  try {
    const stats = await runFreshDevBuild();

    console.log(
      `[dev] Rebuilt (${reason}) in ${stats.elapsedMs.toFixed(1)} ms`,
    );

    for (const client of sseClients) {
      client.write("data: reload\n\n");
    }
  } catch (error) {
    console.error("[dev] Build error:", error);
  } finally {
    building = false;

    if (pendingRebuild) {
      pendingRebuild = false;
      void triggerRebuild("queued");
    }
  }
}

const watchTargets = [
  "content",
  "src",
  "lib",
  "styles",
  "config",
  "data",
  "public",
];
const watchers = [];

for (const dir of watchTargets) {
  const full = path.join(ROOT, dir);

  if (!fs.existsSync(full)) {
    continue;
  }

  const watcher = fs.watch(full, { recursive: true }, (_event, fileName) => {
    clearTimeout(rebuildTimer);
    rebuildTimer = setTimeout(() => {
      void triggerRebuild(fileName ? `${dir}/${fileName}` : dir);
    }, 80);
  });

  watchers.push(watcher);
}

server.listen(PORT, HOST, () => {
  console.log(`Dev server ready at http://${HOST}:${PORT}`);
});

const shutdown = () => {
  watchers.forEach((w) => w.close());
  sseClients.forEach((c) => c.end());
  server.close(() => process.exit(0));
};

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
