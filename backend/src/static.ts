import { createReadStream, existsSync, statSync } from "node:fs";
import { extname, join, normalize, resolve, sep } from "node:path";
import type { IncomingMessage, ServerResponse } from "node:http";

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".map": "application/json; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".wasm": "application/wasm",
  ".webmanifest": "application/manifest+json",
};

export function serveStatic(staticDir: string, req: IncomingMessage, res: ServerResponse): boolean {
  if (!staticDir || !existsSync(staticDir)) return false;
  const url = new URL(req.url ?? "/", "http://localhost");
  const requested = decodeURIComponent(url.pathname);
  const safe = normalize(requested).replace(/^(\.\.(\/|\\|$))+/, "");
  const relative = safe === "/" ? "index.html" : safe.replace(/^[/\\]/, "");
  const candidate = resolve(staticDir, relative);
  if (!candidate.startsWith(resolve(staticDir) + sep) && candidate !== resolve(staticDir)) {
    res.writeHead(400).end("Bad path");
    return true;
  }

  const filePath = existsSync(candidate) && statSync(candidate).isFile() ? candidate : join(staticDir, "index.html");
  if (!existsSync(filePath)) return false;

  const type = MIME[extname(filePath)] ?? "application/octet-stream";
  res.writeHead(200, {
    "content-type": type,
    "cache-control": filePath.endsWith("index.html") ? "no-cache" : "public, max-age=3600",
  });
  createReadStream(filePath).pipe(res);
  return true;
}
