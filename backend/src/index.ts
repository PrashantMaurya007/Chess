import { createServer } from "node:http";
import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { WebSocketServer } from "ws";
import { userFromRequest } from "./auth.js";
import { config } from "./config.js";
import { initDb } from "./db.js";
import { GameManager } from "./GameManager.js";
import { handleApi } from "./http.js";
import { log } from "./log.js";
import { serveStatic } from "./static.js";

const here = dirname(fileURLToPath(import.meta.url));

function resolveStaticDir(): string {
  const candidates = [
    config.staticDir,
    resolve(process.cwd(), "frontend/dist"),
    resolve(process.cwd(), "../frontend/dist"),
    resolve(here, "../../../frontend/dist"),
    resolve(here, "../../frontend/dist"),
    resolve(here, "../../dist"),
  ].filter(Boolean);
  return candidates.find((dir) => existsSync(dir)) ?? "";
}

export async function createAppServer() {
  await initDb();
  const manager = new GameManager();
  const staticDir = resolveStaticDir();

  const server = createServer((req, res) => {
    void (async () => {
      const url = new URL(req.url ?? "/", "http://localhost");
      if (url.pathname === "/health") {
        res.writeHead(200, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
        res.end(JSON.stringify({ ok: true, ...manager.stats(), now: Date.now() }));
        return;
      }
      if (url.pathname === "/api/meta") {
        res.writeHead(200, { "content-type": "application/json; charset=utf-8" });
        res.end(JSON.stringify({ name: "Chess", wsPath: "/ws" }));
        return;
      }
      if (await handleApi(req, res, manager)) return;
      if (serveStatic(staticDir, req, res)) return;
      res.writeHead(staticDir ? 404 : 200, { "content-type": "text/plain; charset=utf-8" });
      res.end(staticDir ? "Not found" : "Chess server is running. Build the frontend to serve the UI.");
    })().catch((error: unknown) => {
      log.error("request_failed", { error: error instanceof Error ? error.message : "error" });
      if (!res.headersSent) {
        res.writeHead(500, { "content-type": "application/json; charset=utf-8" });
        res.end(JSON.stringify({ error: "Server error." }));
      }
    });
  });

  const wss = new WebSocketServer({ server, path: "/ws", maxPayload: config.maxMessageBytes });
  wss.on("connection", (socket, req) => {
    void userFromRequest(req).then((user) => manager.addSocket(socket, user));
  });

  return { server, manager, staticDir, wss };
}

const isDirectRun = process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1]);

if (isDirectRun) {
  const { server, manager, staticDir } = await createAppServer();
  manager.start();
  server.listen(config.port, config.host, () => {
    log.info("server_listen", { host: config.host, port: config.port, staticDir: staticDir || null });
  });

  const shutdown = () => {
    log.info("server_shutdown");
    manager.stop();
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 2_000).unref();
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}
