import assert from "node:assert/strict";
import { createServer } from "node:http";
import { after, before, describe, it } from "node:test";
import { WebSocket } from "ws";
import { createAppServer } from "../src/index.js";
import type { ServerMessage } from "../../shared/protocol.js";

type Inbox = ServerMessage[];

function waitFor(inbox: Inbox, type: ServerMessage["type"], timeoutMs = 2_000): Promise<ServerMessage> {
  const started = Date.now();
  return new Promise((resolve, reject) => {
    const tick = () => {
      const found = inbox.find((message) => message.type === type);
      if (found) {
        resolve(found);
        return;
      }
      if (Date.now() - started > timeoutMs) {
        reject(new Error(`Timed out waiting for ${type}. Saw: ${inbox.map((m) => m.type).join(",")}`));
        return;
      }
      setTimeout(tick, 15);
    };
    tick();
  });
}

function connect(port: number): Promise<{ ws: WebSocket; inbox: Inbox }> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
    const inbox: Inbox = [];
    ws.on("message", (data) => {
      inbox.push(JSON.parse(data.toString()) as ServerMessage);
    });
    ws.on("open", () => resolve({ ws, inbox }));
    ws.on("error", reject);
  });
}

function send(ws: WebSocket, message: unknown): void {
  ws.send(JSON.stringify(message));
}

describe("socket protocol", () => {
  let port = 0;
  let close: () => Promise<void>;

  before(async () => {
    process.env.CHESS_GRACE_MS = "400";
    process.env.CHESS_PGLITE_MEMORY = "1";
    const app = await createAppServer();
    app.manager.start();
    await new Promise<void>((resolve) => {
      app.server.listen(0, "127.0.0.1", () => resolve());
    });
    const address = app.server.address();
    if (!address || typeof address === "string") throw new Error("No port");
    port = address.port;
    close = () =>
      new Promise((resolve) => {
        app.manager.stop();
        for (const client of app.wss.clients) client.terminate();
        app.wss.close();
        app.server.closeAllConnections();
        app.server.close(() => resolve());
      });
  });

  after(async () => {
    await close();
  });

  it("exposes health", async () => {
    const res = await fetch(`http://127.0.0.1:${port}/health`);
    assert.equal(res.status, 200);
    const body = (await res.json()) as { ok: boolean };
    assert.equal(body.ok, true);
  });

  it("matches two queued players and accepts moves from both sides", async () => {
    const a = await connect(port);
    const b = await connect(port);
    send(a.ws, { type: "hello", name: "Ada" });
    send(b.ws, { type: "hello", name: "Ben" });
    await waitFor(a.inbox, "welcome");
    await waitFor(b.inbox, "welcome");

    send(a.ws, { type: "queue", timeControl: "5+0" });
    await waitFor(a.inbox, "queued");
    send(b.ws, { type: "queue", timeControl: "5+0" });

    const aState = (await waitFor(a.inbox, "state")) as Extract<ServerMessage, { type: "state" }>;
    const bStateMsg = (await waitFor(b.inbox, "state")) as Extract<ServerMessage, { type: "state" }>;
    assert.equal(aState.state.status, "playing");
    assert.notEqual(aState.state.you, bStateMsg.state.you);

    const white = aState.state.you === "white" ? a : b;
    const black = white === a ? b : a;
    send(white.ws, { type: "move", from: "e2", to: "e4" });

    const afterWhite = await waitUntilFen(white.inbox, (fen) => fen.includes(" b "));
    assert.equal(afterWhite.state.history[0]?.san, "e4");

    send(black.ws, { type: "move", from: "e7", to: "e5" });
    const afterBlack = await waitUntilFen(black.inbox, (fen) => fen.includes(" w ") && fen.includes("4p"));
    assert.equal(afterBlack.state.history.length, 2);

    a.ws.close();
    b.ws.close();
  });

  it("lets a private game be joined by invite code", async () => {
    const host = await connect(port);
    const guest = await connect(port);
    send(host.ws, { type: "hello", name: "Host" });
    send(guest.ws, { type: "hello", name: "Guest" });
    await waitFor(host.inbox, "welcome");
    await waitFor(guest.inbox, "welcome");
    send(host.ws, { type: "create_game", timeControl: "3+2" });
    const created = (await waitFor(host.inbox, "game_created")) as Extract<ServerMessage, { type: "game_created" }>;
    send(guest.ws, { type: "join_game", code: created.inviteCode });
    const guestState = await waitUntilStatus(guest.inbox, "playing");
    assert.equal(guestState.state.you === "white" || guestState.state.you === "black", true);
    host.ws.close();
    guest.ws.close();
  });

  it("reconnects a dropped player with the same session token", async () => {
    const a = await connect(port);
    const b = await connect(port);
    send(a.ws, { type: "hello", name: "Ada" });
    send(b.ws, { type: "hello", name: "Ben" });
    const welcome = (await waitFor(a.inbox, "welcome")) as Extract<ServerMessage, { type: "welcome" }>;
    await waitFor(b.inbox, "welcome");
    send(a.ws, { type: "create_game", timeControl: "10+0" });
    const created = (await waitFor(a.inbox, "game_created")) as Extract<ServerMessage, { type: "game_created" }>;
    send(b.ws, { type: "join_game", code: created.inviteCode });
    await waitUntilStatus(a.inbox, "playing");
    a.ws.close();

    const again = await connect(port);
    send(again.ws, { type: "hello", name: "Ada", sessionToken: welcome.sessionToken });
    const restored = await waitUntilStatus(again.inbox, "playing");
    assert.equal(restored.state.gameId, created.gameId);
    again.ws.close();
    b.ws.close();
  });
});

async function waitUntilFen(
  inbox: Inbox,
  predicate: (fen: string) => boolean,
): Promise<Extract<ServerMessage, { type: "state" }>> {
  const started = Date.now();
  while (Date.now() - started < 2_000) {
    const states = inbox.filter((message): message is Extract<ServerMessage, { type: "state" }> => message.type === "state");
    const match = [...states].reverse().find((message) => predicate(message.state.fen));
    if (match) return match;
    await new Promise((resolve) => setTimeout(resolve, 15));
  }
  throw new Error("Timed out waiting for fen");
}

async function waitUntilStatus(
  inbox: Inbox,
  status: string,
): Promise<Extract<ServerMessage, { type: "state" }>> {
  const started = Date.now();
  while (Date.now() - started < 2_000) {
    const states = inbox.filter((message): message is Extract<ServerMessage, { type: "state" }> => message.type === "state");
    const match = [...states].reverse().find((message) => message.state.status === status);
    if (match) return match;
    await new Promise((resolve) => setTimeout(resolve, 15));
  }
  throw new Error(`Timed out waiting for status ${status}`);
}

void createServer;
