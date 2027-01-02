export const TIME_CONTROL_IDS = ["1+0", "3+2", "5+0", "10+0"] as const;
export type TimeControlId = (typeof TIME_CONTROL_IDS)[number];

export const TIME_CONTROLS: Record<
  TimeControlId,
  { id: TimeControlId; label: string; initialMs: number; incrementMs: number }
> = {
  "1+0": { id: "1+0", label: "1+0 Bullet", initialMs: 60_000, incrementMs: 0 },
  "3+2": { id: "3+2", label: "3+2 Blitz", initialMs: 180_000, incrementMs: 2_000 },
  "5+0": { id: "5+0", label: "5+0 Blitz", initialMs: 300_000, incrementMs: 0 },
  "10+0": { id: "10+0", label: "10+0 Rapid", initialMs: 600_000, incrementMs: 0 },
};

export type PlayerColor = "white" | "black";
export type SeatRole = PlayerColor | "spectator";
export type GameStatus = "waiting" | "playing" | "finished";
export type GameOverReason =
  | "checkmate"
  | "stalemate"
  | "threefold"
  | "fifty_move"
  | "insufficient_material"
  | "timeout"
  | "resign"
  | "draw_agreement"
  | "abandonment"
  | "aborted";

export type PieceSymbol = "p" | "n" | "b" | "r" | "q" | "k";
export type PromotionPiece = "q" | "r" | "b" | "n";

export type ClockSnapshot = {
  whiteMs: number;
  blackMs: number;
  running: PlayerColor | null;
  updatedAt: number;
};

export type SeatPublic = {
  name: string;
  connected: boolean;
  rating?: number;
  username?: string;
};

export type HistoryMove = {
  san: string;
  from: string;
  to: string;
  promotion?: PromotionPiece;
  captured?: PieceSymbol;
};

export type GameResult = {
  winner: PlayerColor | null;
  reason: GameOverReason;
};

export type GameState = {
  gameId: string;
  inviteCode: string | null;
  status: GameStatus;
  fen: string;
  turn: PlayerColor;
  you: SeatRole;
  white: SeatPublic;
  black: SeatPublic | null;
  clocks: ClockSnapshot;
  timeControl: TimeControlId;
  history: HistoryMove[];
  lastMove: { from: string; to: string } | null;
  drawOffer: PlayerColor | null;
  rematch: { white: boolean; black: boolean };
  result: GameResult | null;
  capturedByWhite: PieceSymbol[];
  capturedByBlack: PieceSymbol[];
  inCheck: boolean;
  startedAt: number | null;
  endedAt: number | null;
  spectatorCount: number;
};

export type LiveGameSummary = {
  gameId: string;
  white: string;
  black: string;
  timeControl: TimeControlId;
  spectatorCount: number;
  moveCount: number;
};

export type ClientMessage =
  | { type: "hello"; name: string; sessionToken?: string }
  | { type: "queue"; timeControl: TimeControlId }
  | { type: "cancel_queue" }
  | { type: "create_game"; timeControl: TimeControlId }
  | { type: "join_game"; code: string }
  | { type: "spectate"; gameId: string }
  | { type: "list_games" }
  | { type: "move"; from: string; to: string; promotion?: PromotionPiece }
  | { type: "resign" }
  | { type: "offer_draw" }
  | { type: "accept_draw" }
  | { type: "decline_draw" }
  | { type: "rematch" }
  | { type: "chat"; text: string; channel?: "player" | "spectator" }
  | { type: "ping"; t: number }
  | { type: "leave" };

export type ServerMessage =
  | {
      type: "welcome";
      playerId: string;
      sessionToken: string;
      name: string;
      user?: { id: string; username: string; rating: number; isAdmin: boolean };
    }
  | { type: "error"; code: string; message: string }
  | { type: "queued"; timeControl: TimeControlId }
  | { type: "queue_left" }
  | { type: "game_created"; gameId: string; inviteCode: string; timeControl: TimeControlId }
  | { type: "state"; state: GameState }
  | { type: "chat"; from: SeatRole; name: string; text: string; at: number; channel: "player" | "spectator" }
  | { type: "game_list"; games: LiveGameSummary[] }
  | { type: "pong"; t: number }
  | { type: "left" };

const SQUARE_RE = /^[a-h][1-8]$/;
const NAME_RE = /^[\p{L}\p{N} _.-]+$/u;
const CODE_RE = /^[A-HJ-NP-Z2-9]{6}$/;
const GAME_ID_RE = /^[a-zA-Z0-9_-]{8,64}$/;

export function isTimeControlId(value: unknown): value is TimeControlId {
  return typeof value === "string" && (TIME_CONTROL_IDS as readonly string[]).includes(value);
}

export function sanitizeName(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const name = raw.trim().replace(/\s+/g, " ");
  if (name.length < 2 || name.length > 20) return null;
  if (!NAME_RE.test(name)) return null;
  return name;
}

export function sanitizeChat(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const text = raw.replace(/[\u0000-\u001F\u007F]/g, "").trim();
  if (text.length < 1 || text.length > 200) return null;
  return text;
}

export function sanitizeInviteCode(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const code = raw.trim().toUpperCase();
  return CODE_RE.test(code) ? code : null;
}

export function sanitizeGameId(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const id = raw.trim();
  return GAME_ID_RE.test(id) ? id : null;
}

export function isSquare(value: unknown): value is string {
  return typeof value === "string" && SQUARE_RE.test(value);
}

export function isPromotion(value: unknown): value is PromotionPiece {
  return value === "q" || value === "r" || value === "b" || value === "n";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function parseClientMessage(raw: unknown): ClientMessage | { error: string } {
  if (!isRecord(raw) || typeof raw.type !== "string") {
    return { error: "Message must be an object with a type." };
  }

  switch (raw.type) {
    case "hello": {
      const name = sanitizeName(raw.name);
      if (!name) return { error: "Display name must be 2–20 letters, numbers, spaces, or ._- ." };
      const sessionToken =
        typeof raw.sessionToken === "string" && raw.sessionToken.length >= 16 && raw.sessionToken.length <= 80
          ? raw.sessionToken
          : undefined;
      return sessionToken ? { type: "hello", name, sessionToken } : { type: "hello", name };
    }
    case "queue": {
      if (!isTimeControlId(raw.timeControl)) return { error: "Unknown time control." };
      return { type: "queue", timeControl: raw.timeControl };
    }
    case "cancel_queue":
      return { type: "cancel_queue" };
    case "create_game": {
      if (!isTimeControlId(raw.timeControl)) return { error: "Unknown time control." };
      return { type: "create_game", timeControl: raw.timeControl };
    }
    case "join_game": {
      const code = sanitizeInviteCode(raw.code);
      if (!code) return { error: "Invite code must be 6 characters." };
      return { type: "join_game", code };
    }
    case "spectate": {
      const gameId = sanitizeGameId(raw.gameId);
      if (!gameId) return { error: "Invalid game id." };
      return { type: "spectate", gameId };
    }
    case "list_games":
      return { type: "list_games" };
    case "move": {
      if (!isSquare(raw.from) || !isSquare(raw.to)) return { error: "Move squares must be like e2." };
      if (raw.promotion !== undefined && !isPromotion(raw.promotion)) {
        return { error: "Promotion must be q, r, b, or n." };
      }
      return raw.promotion
        ? { type: "move", from: raw.from, to: raw.to, promotion: raw.promotion }
        : { type: "move", from: raw.from, to: raw.to };
    }
    case "resign":
      return { type: "resign" };
    case "offer_draw":
      return { type: "offer_draw" };
    case "accept_draw":
      return { type: "accept_draw" };
    case "decline_draw":
      return { type: "decline_draw" };
    case "rematch":
      return { type: "rematch" };
    case "chat": {
      const text = sanitizeChat(raw.text);
      if (!text) return { error: "Chat must be 1–200 visible characters." };
      const channel = raw.channel === "spectator" ? "spectator" : "player";
      return { type: "chat", text, channel };
    }
    case "ping": {
      if (typeof raw.t !== "number" || !Number.isFinite(raw.t)) return { error: "Invalid ping." };
      return { type: "ping", t: raw.t };
    }
    case "leave":
      return { type: "leave" };
    default:
      return { error: "Unknown message type." };
  }
}

export function parseWireMessage(data: string): ClientMessage | { error: string } {
  if (data.length > 4_096) return { error: "Message too large." };
  try {
    return parseClientMessage(JSON.parse(data) as unknown);
  } catch {
    return { error: "Message must be valid JSON." };
  }
}

export function colorFromTurn(turn: "w" | "b"): PlayerColor {
  return turn === "w" ? "white" : "black";
}

export function opponentOf(color: PlayerColor): PlayerColor {
  return color === "white" ? "black" : "white";
}
