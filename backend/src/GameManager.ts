import type { WebSocket } from "ws";
import {
  parseWireMessage,
  type ClientMessage,
  type LiveGameSummary,
  type ServerMessage,
  type TimeControlId,
} from "../../shared/protocol.js";
import type { AuthUser } from "./auth.js";
import { config } from "./config.js";
import { sql } from "./db.js";
import { Game, type Seat } from "./Game.js";
import { createId, createSessionToken } from "./ids.js";
import { log } from "./log.js";
import { filterProfanity } from "./profanity.js";
import { RateLimiter } from "./rateLimit.js";
import { persistFinishedGame } from "./records.js";

type Session = {
  playerId: string;
  token: string;
  name: string;
  socket: WebSocket | null;
  gameId: string | null;
  queued: TimeControlId | null;
  lastSeen: number;
  user: AuthUser | null;
};

type Challenge = {
  id: string;
  fromUserId: string;
  fromName: string;
  toUserId: string;
  toName: string;
  timeControl: TimeControlId;
};

type Client = {
  socket: WebSocket;
  session: Session | null;
  limiter: RateLimiter;
  chatLimiter: RateLimiter;
  alive: boolean;
};

export class GameManager {
  private readonly sessionsByToken = new Map<string, Session>();
  private readonly sessionsByPlayer = new Map<string, Session>();
  private readonly clients = new Map<WebSocket, Client>();
  private readonly games = new Map<string, Game>();
  private readonly gamesByCode = new Map<string, string>();
  private readonly queues = new Map<TimeControlId, string[]>();
  private readonly graceTimers = new Map<string, NodeJS.Timeout>();
  private tickTimer: NodeJS.Timeout | null = null;
  private heartbeatTimer: NodeJS.Timeout | null = null;
  private readonly challenges = new Map<string, Challenge>();
  private readonly persisted = new Set<string>();

  start(): void {
    this.tickTimer = setInterval(() => this.tick(), config.clockTickMs);
    this.heartbeatTimer = setInterval(() => this.heartbeat(), config.heartbeatMs);
    this.tickTimer.unref();
    this.heartbeatTimer.unref();
  }

  stop(): void {
    if (this.tickTimer) clearInterval(this.tickTimer);
    if (this.heartbeatTimer) clearInterval(this.heartbeatTimer);
    for (const timer of this.graceTimers.values()) clearTimeout(timer);
    this.graceTimers.clear();
  }

  stats(): { games: number; queued: number; connections: number } {
    let queued = 0;
    for (const list of this.queues.values()) queued += list.length;
    return { games: this.games.size, queued, connections: this.clients.size };
  }

  addSocket(socket: WebSocket, user: AuthUser | null = null): void {
    const client: Client = {
      socket,
      session: null,
      limiter: new RateLimiter(config.maxMessagesPerSecond, 1_000),
      chatLimiter: new RateLimiter(config.maxChatPerTenSec, 10_000),
      alive: true,
    };
    (client as Client & { user?: AuthUser | null }).user = user;
    this.clients.set(socket, client);

    socket.on("pong", () => {
      client.alive = true;
    });

    socket.on("message", (data, isBinary) => {
      if (isBinary) {
        this.send(socket, { type: "error", code: "binary", message: "Binary messages are not supported." });
        return;
      }
      const text = typeof data === "string" ? data : data.toString();
      this.onRaw(client, text);
    });

    socket.on("close", () => this.onClose(client));
    socket.on("error", (error) => {
      log.warn("socket_error", { error: error.message });
    });
  }

  private onRaw(client: Client, text: string): void {
    if (!client.limiter.allow()) {
      this.send(client.socket, { type: "error", code: "rate_limited", message: "Too many messages. Slow down." });
      return;
    }
    if (Buffer.byteLength(text) > config.maxMessageBytes) {
      this.send(client.socket, { type: "error", code: "too_large", message: "Message too large." });
      return;
    }
    const parsed = parseWireMessage(text);
    if ("error" in parsed) {
      this.send(client.socket, { type: "error", code: "bad_message", message: parsed.error });
      return;
    }
    this.onMessage(client, parsed);
  }

  private onMessage(client: Client, message: ClientMessage): void {
    if (message.type === "hello") {
      this.handleHello(client, message.name, message.sessionToken);
      return;
    }
    if (message.type === "ping") {
      this.send(client.socket, { type: "pong", t: message.t });
      return;
    }
    if (!client.session) {
      this.send(client.socket, { type: "error", code: "unauthenticated", message: "Send hello first." });
      return;
    }
    client.session.lastSeen = Date.now();

    switch (message.type) {
      case "queue":
        this.handleQueue(client.session, message.timeControl);
        break;
      case "cancel_queue":
        this.leaveQueue(client.session);
        this.sendSession(client.session, { type: "queue_left" });
        break;
      case "create_game":
        this.handleCreate(client.session, message.timeControl);
        break;
      case "join_game":
        this.handleJoin(client.session, message.code);
        break;
      case "spectate":
        this.handleSpectate(client.session, message.gameId);
        break;
      case "list_games":
        this.sendSession(client.session, { type: "game_list", games: this.liveGames() });
        break;
      case "move":
        this.handleMove(client.session, message.from, message.to, message.promotion);
        break;
      case "resign":
        this.handleGameAction(client.session, (game) => game.resign(client.session!.playerId));
        break;
      case "offer_draw":
        this.handleGameAction(client.session, (game) => game.offerDraw(client.session!.playerId));
        break;
      case "accept_draw":
        this.handleGameAction(client.session, (game) => game.acceptDraw(client.session!.playerId));
        break;
      case "decline_draw":
        this.handleGameAction(client.session, (game) => game.declineDraw(client.session!.playerId));
        break;
      case "rematch":
        this.handleRematch(client.session);
        break;
      case "chat":
        this.handleChat(client, message.text, message.channel ?? "player");
        break;
      case "leave":
        this.handleLeave(client.session);
        break;
      default:
        break;
    }
  }

  private handleHello(client: Client, name: string, sessionToken?: string): void {
    const user = (client as Client & { user?: AuthUser | null }).user ?? null;
    const display = user?.username ?? name;
    if (sessionToken) {
      const existing = this.sessionsByToken.get(sessionToken);
      if (existing) {
        if (existing.socket && existing.socket !== client.socket) {
          try {
            existing.socket.close(4000, "replaced");
          } catch {
            /* ignore */
          }
        }
        existing.socket = client.socket;
        existing.name = display;
        existing.user = user;
        existing.lastSeen = Date.now();
        client.session = existing;
        this.clearGrace(existing.playerId);
        this.send(client.socket, {
          type: "welcome",
          playerId: existing.playerId,
          sessionToken: existing.token,
          name: existing.name,
          ...(existing.user
            ? { user: { id: existing.user.id, username: existing.user.username, rating: existing.user.rating, isAdmin: existing.user.isAdmin } }
            : {}),
        });
        if (existing.gameId) {
          const game = this.games.get(existing.gameId);
          if (game) {
            game.setConnected(existing.playerId, true);
            this.broadcastState(game);
            log.info("player_reconnected", { playerId: existing.playerId, gameId: game.id });
          }
        } else if (existing.queued) {
          this.sendSession(existing, { type: "queued", timeControl: existing.queued });
        }
        return;
      }
    }

    const session: Session = {
      playerId: createId("p"),
      token: createSessionToken(),
      name: display,
      socket: client.socket,
      gameId: null,
      queued: null,
      lastSeen: Date.now(),
      user,
    };
    this.sessionsByToken.set(session.token, session);
    this.sessionsByPlayer.set(session.playerId, session);
    client.session = session;
    this.send(client.socket, {
      type: "welcome",
      playerId: session.playerId,
      sessionToken: session.token,
      name: session.name,
      ...(session.user
        ? { user: { id: session.user.id, username: session.user.username, rating: session.user.rating, isAdmin: session.user.isAdmin } }
        : {}),
    });
    log.info("player_hello", { playerId: session.playerId });
  }

  private handleQueue(session: Session, timeControl: TimeControlId): void {
    if (session.gameId) {
      this.sendSession(session, { type: "error", code: "already_in_game", message: "Leave the current game first." });
      return;
    }
    this.leaveQueue(session);
    const queue = this.queues.get(timeControl) ?? [];
    const opponentId = queue.find((id) => id !== session.playerId);
    if (opponentId) {
      this.queues.set(
        timeControl,
        queue.filter((id) => id !== opponentId),
      );
      const opponent = this.sessionsByPlayer.get(opponentId);
      if (!opponent) {
        this.enqueue(session, timeControl);
        return;
      }
      opponent.queued = null;
      this.startMatch(opponent, session, timeControl);
      return;
    }
    this.enqueue(session, timeControl);
  }

  private enqueue(session: Session, timeControl: TimeControlId): void {
    const queue = this.queues.get(timeControl) ?? [];
    if (!queue.includes(session.playerId)) queue.push(session.playerId);
    this.queues.set(timeControl, queue);
    session.queued = timeControl;
    this.sendSession(session, { type: "queued", timeControl });
    log.info("player_queued", { playerId: session.playerId, timeControl });
  }

  private handleCreate(session: Session, timeControl: TimeControlId): void {
    if (session.gameId) {
      this.sendSession(session, { type: "error", code: "already_in_game", message: "Leave the current game first." });
      return;
    }
    this.leaveQueue(session);
    const game = new Game({
      white: this.toSeat(session),
      timeControl,
      invite: true,
    });
    this.registerGame(game);
    session.gameId = game.id;
    this.sendSession(session, {
      type: "game_created",
      gameId: game.id,
      inviteCode: game.inviteCode ?? "",
      timeControl,
    });
    this.sendSession(session, { type: "state", state: game.snapshotFor(session.playerId) });
    log.info("private_game_created", { gameId: game.id, playerId: session.playerId });
  }

  private handleJoin(session: Session, code: string): void {
    if (session.gameId) {
      const current = this.games.get(session.gameId);
      if (current?.inviteCode === code) {
        this.sendSession(session, { type: "state", state: current.snapshotFor(session.playerId) });
        return;
      }
      this.sendSession(session, { type: "error", code: "already_in_game", message: "Leave the current game first." });
      return;
    }
    const gameId = this.gamesByCode.get(code);
    const game = gameId ? this.games.get(gameId) : undefined;
    if (!game) {
      this.sendSession(session, { type: "error", code: "not_found", message: "No game found for that invite code." });
      return;
    }
    if (game.status === "waiting" && !game.black) {
      this.leaveQueue(session);
      game.sitBlack(this.toSeat(session));
      session.gameId = game.id;
      this.broadcastState(game);
      log.info("private_game_joined", { gameId: game.id, playerId: session.playerId });
      return;
    }
    this.handleSpectate(session, game.id);
  }

  private handleSpectate(session: Session, gameId: string): void {
    const game = this.games.get(gameId);
    if (!game) {
      this.sendSession(session, { type: "error", code: "not_found", message: "That game is no longer available." });
      return;
    }
    if (game.colorOf(session.playerId)) {
      session.gameId = game.id;
      this.sendSession(session, { type: "state", state: game.snapshotFor(session.playerId) });
      return;
    }
    if (session.gameId && session.gameId !== game.id) {
      this.handleLeave(session);
    }
    this.leaveQueue(session);
    game.addSpectator(this.toSeat(session));
    session.gameId = game.id;
    this.broadcastState(game);
  }

  private handleMove(session: Session, from: string, to: string, promotion?: "q" | "r" | "b" | "n"): void {
    const game = session.gameId ? this.games.get(session.gameId) : undefined;
    if (!game) {
      this.sendSession(session, { type: "error", code: "no_game", message: "You are not in a game." });
      return;
    }
    const result = game.applyMove(session.playerId, from, to, promotion);
    if (!result.ok) {
      this.sendSession(session, { type: "error", code: result.code, message: result.message });
      this.sendSession(session, { type: "state", state: game.snapshotFor(session.playerId) });
      return;
    }
    this.broadcastState(game);
  }

  private handleGameAction(
    session: Session,
    action: (game: Game) => { ok: true } | { ok: false; code: string; message: string },
  ): void {
    const game = session.gameId ? this.games.get(session.gameId) : undefined;
    if (!game) {
      this.sendSession(session, { type: "error", code: "no_game", message: "You are not in a game." });
      return;
    }
    const result = action(game);
    if (!result.ok) {
      this.sendSession(session, { type: "error", code: result.code, message: result.message });
      return;
    }
    this.broadcastState(game);
  }

  private handleRematch(session: Session): void {
    const game = session.gameId ? this.games.get(session.gameId) : undefined;
    if (!game || !game.black) {
      this.sendSession(session, { type: "error", code: "no_game", message: "You are not in a finished game." });
      return;
    }
    const result = game.requestRematch(session.playerId);
    if (!result.ok) {
      this.sendSession(session, { type: "error", code: result.code, message: result.message });
      return;
    }
    if (!game.bothWantRematch()) {
      this.broadcastState(game);
      return;
    }
    const whiteSession = this.sessionsByPlayer.get(game.black.playerId);
    const blackSession = this.sessionsByPlayer.get(game.white.playerId);
    this.unregisterGame(game);
    if (!whiteSession || !blackSession) return;
    this.startMatch(whiteSession, blackSession, game.timeControl, true);
  }

  private handleChat(client: Client, text: string, channel: "player" | "spectator" = "player"): void {
    const session = client.session;
    if (!session?.gameId) {
      this.sendSession(session!, { type: "error", code: "no_game", message: "Join a game to chat." });
      return;
    }
    if (!client.chatLimiter.allow()) {
      this.send(client.socket, { type: "error", code: "rate_limited", message: "Chat is rate limited." });
      return;
    }
    const game = this.games.get(session.gameId);
    if (!game) return;
    const from = game.roleOf(session.playerId) ?? "spectator";
    if (from === "spectator" && channel === "player") {
      this.sendSession(session, { type: "error", code: "spectator_chat", message: "Spectators use spectator chat." });
      return;
    }
    if (from !== "spectator" && channel === "spectator") {
      channel = "player";
    }
    const payload: ServerMessage = {
      type: "chat",
      from,
      name: session.name,
      text: filterProfanity(text),
      at: Date.now(),
      channel: from === "spectator" ? "spectator" : channel,
    };
    this.forEachParticipant(game, (participant) => {
      if (payload.channel === "player" && game.spectators.has(participant.playerId)) return;
      this.sendSession(participant, payload);
    });
  }

  private handleLeave(session: Session): void {
    this.leaveQueue(session);
    if (!session.gameId) {
      this.sendSession(session, { type: "left" });
      return;
    }
    const game = this.games.get(session.gameId);
    session.gameId = null;
    this.sendSession(session, { type: "left" });
    if (!game) return;
    if (game.spectators.has(session.playerId)) {
      game.removeSpectator(session.playerId);
      this.broadcastState(game);
      return;
    }
    if (game.status === "playing" || game.status === "waiting") {
      game.abandon(session.playerId);
      this.broadcastState(game);
    }
  }

  private startMatch(white: Session, black: Session, timeControl: TimeControlId, swapped = false): void {
    const first = swapped ? white : Math.random() < 0.5 ? white : black;
    const second = first === white ? black : white;
    const game = new Game({
      white: this.toSeat(first),
      timeControl,
    });
    game.sitBlack(this.toSeat(second));
    this.registerGame(game);
    first.gameId = game.id;
    second.gameId = game.id;
    first.queued = null;
    second.queued = null;
    this.broadcastState(game);
    log.info("match_started", { gameId: game.id, timeControl, white: first.playerId, black: second.playerId });
  }

  private onClose(client: Client): void {
    this.clients.delete(client.socket);
    const session = client.session;
    if (!session || session.socket !== client.socket) return;
    session.socket = null;
    this.leaveQueue(session);
    if (!session.gameId) return;
    const game = this.games.get(session.gameId);
    if (!game) return;
    if (game.spectators.has(session.playerId)) {
      game.removeSpectator(session.playerId);
      session.gameId = null;
      this.broadcastState(game);
      return;
    }
    game.setConnected(session.playerId, false);
    this.broadcastState(game);
    this.armGrace(session, game);
    log.info("player_disconnected", { playerId: session.playerId, gameId: game.id });
  }

  private armGrace(session: Session, game: Game): void {
    this.clearGrace(session.playerId);
    const timer = setTimeout(() => {
      this.graceTimers.delete(session.playerId);
      if (session.socket) return;
      if (session.gameId !== game.id) return;
      game.abandon(session.playerId);
      session.gameId = null;
      this.broadcastState(game);
      log.info("player_abandoned", { playerId: session.playerId, gameId: game.id });
    }, config.graceMs);
    this.graceTimers.set(session.playerId, timer);
  }

  private clearGrace(playerId: string): void {
    const timer = this.graceTimers.get(playerId);
    if (timer) clearTimeout(timer);
    this.graceTimers.delete(playerId);
  }

  private tick(): void {
    const now = Date.now();
    for (const game of this.games.values()) {
      if (game.flagIfTimedOut(now)) {
        this.broadcastState(game);
        log.info("game_timeout", { gameId: game.id, winner: game.result?.winner });
      }
      if (game.status === "waiting" && now - game.createdAt > config.waitingGameTtlMs) {
        game.abort(now);
        this.broadcastState(game);
      }
      if (game.status === "finished" && game.endedAt && now - game.endedAt > config.finishedGameTtlMs) {
        this.expireGame(game);
      }
    }
  }

  private heartbeat(): void {
    for (const client of this.clients.values()) {
      if (!client.alive) {
        client.socket.terminate();
        continue;
      }
      client.alive = false;
      try {
        client.socket.ping();
      } catch {
        client.socket.terminate();
      }
    }
  }

  private expireGame(game: Game): void {
    this.forEachParticipant(game, (session) => {
      if (session.gameId === game.id) session.gameId = null;
    });
    this.unregisterGame(game);
  }

  private registerGame(game: Game): void {
    this.games.set(game.id, game);
    if (game.inviteCode) this.gamesByCode.set(game.inviteCode, game.id);
  }

  private unregisterGame(game: Game): void {
    this.games.delete(game.id);
    if (game.inviteCode) this.gamesByCode.delete(game.inviteCode);
  }

  private leaveQueue(session: Session): void {
    if (!session.queued) return;
    const queue = this.queues.get(session.queued) ?? [];
    this.queues.set(
      session.queued,
      queue.filter((id) => id !== session.playerId),
    );
    session.queued = null;
  }

  private liveGames(): LiveGameSummary[] {
    const list: LiveGameSummary[] = [];
    for (const game of this.games.values()) {
      if (game.status !== "playing" || !game.black) continue;
      list.push({
        gameId: game.id,
        white: game.white.name,
        black: game.black.name,
        timeControl: game.timeControl,
        spectatorCount: game.spectators.size,
        moveCount: game.history.length,
      });
    }
    return list.slice(0, 30);
  }

  private broadcastState(game: Game): void {
    this.forEachParticipant(game, (session) => {
      this.sendSession(session, { type: "state", state: game.snapshotFor(session.playerId) });
    });
    void this.persistIfFinished(game);
  }

  private forEachParticipant(game: Game, fn: (session: Session) => void): void {
    const ids = [game.white.playerId, game.black?.playerId, ...game.spectators.keys()];
    for (const id of ids) {
      if (!id) continue;
      const session = this.sessionsByPlayer.get(id);
      if (session) fn(session);
    }
  }

  private toSeat(session: Session): Seat {
    return {
      playerId: session.playerId,
      name: session.name,
      connected: session.socket !== null,
      ...(session.user ? { userId: session.user.id, rating: session.user.rating, username: session.user.username } : {}),
    };
  }

  onlineUsernames(): string[] {
    const names: string[] = [];
    for (const session of this.sessionsByPlayer.values()) {
      if (session.socket && session.user) names.push(session.user.username);
    }
    return names;
  }

  createChallenge(from: AuthUser, toUserId: string, toName: string, timeControl: string): Challenge {
    const control = (["1+0", "3+2", "5+0", "10+0"] as TimeControlId[]).includes(timeControl as TimeControlId)
      ? (timeControl as TimeControlId)
      : "5+0";
    const challenge: Challenge = {
      id: createId("ch"),
      fromUserId: from.id,
      fromName: from.username,
      toUserId,
      toName,
      timeControl: control,
    };
    this.challenges.set(challenge.id, challenge);
    return challenge;
  }

  challengesFor(userId: string): Challenge[] {
    return [...this.challenges.values()].filter((challenge) => challenge.toUserId === userId);
  }

  acceptChallenge(id: string, user: AuthUser): string | null {
    const challenge = this.challenges.get(id);
    if (!challenge || challenge.toUserId !== user.id) return null;
    const from = [...this.sessionsByPlayer.values()].find((session) => session.user?.id === challenge.fromUserId && session.socket);
    const to = [...this.sessionsByPlayer.values()].find((session) => session.user?.id === user.id && session.socket);
    if (!from || !to) return null;
    this.challenges.delete(id);
    this.startMatch(from, to, challenge.timeControl);
    return from.gameId;
  }

  async ensureTournament(): Promise<void> {
    const open = await sql<{ id: string }>(
      "select id from tournaments where ends_at > now() order by starts_at desc limit 1",
    );
    if (open[0]) return;
    const id = createId("tn");
    await sql(
      `insert into tournaments (id, name, time_control, starts_at, ends_at, status)
       values ($1, $2, '3+2', now(), now() + interval '30 minutes', 'live')`,
      [id, "Quick arena"],
    );
  }

  private async persistIfFinished(game: Game): Promise<void> {
    if (game.status !== "finished" || this.persisted.has(game.id) || !game.black) return;
    this.persisted.add(game.id);
    try {
      await persistFinishedGame(game, game.white.userId ?? null, game.black.userId ?? null);
      if (game.white.userId && game.black.userId && game.result && game.result.reason !== "aborted") {
        const whiteScore = game.result.winner === "white" ? 1 : game.result.winner === "black" ? 0 : 0.5;
        const blackScore = 1 - whiteScore;
        await sql(
          `update tournament_players set score = score + $1, games = games + 1
           where user_id = $2 and tournament_id in (select id from tournaments where ends_at > now())`,
          [whiteScore, game.white.userId],
        );
        await sql(
          `update tournament_players set score = score + $1, games = games + 1
           where user_id = $2 and tournament_id in (select id from tournaments where ends_at > now())`,
          [blackScore, game.black.userId],
        );
      }
    } catch (error) {
      this.persisted.delete(game.id);
      log.error("persist_failed", { gameId: game.id, error: error instanceof Error ? error.message : "error" });
    }
  }

  private sendSession(session: Session, message: ServerMessage): void {
    if (!session.socket) return;
    this.send(session.socket, message);
  }

  private send(socket: WebSocket, message: ServerMessage): void {
    if (socket.readyState !== socket.OPEN) return;
    socket.send(JSON.stringify(message));
  }
}
