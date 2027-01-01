import { Chess, type PieceSymbol } from "chess.js";
import {
  TIME_CONTROLS,
  colorFromTurn,
  opponentOf,
  type GameOverReason,
  type GameResult,
  type GameState,
  type GameStatus,
  type HistoryMove,
  type PlayerColor,
  type PromotionPiece,
  type SeatRole,
  type TimeControlId,
} from "../../shared/protocol.js";
import { Clock } from "./Clock.js";
import { createId, createInviteCode } from "./ids.js";

export type Seat = {
  playerId: string;
  name: string;
  connected: boolean;
  userId?: string;
  rating?: number;
  username?: string;
};

export type MoveAttempt =
  | { ok: true }
  | { ok: false; code: string; message: string };

export class Game {
  readonly id: string;
  readonly inviteCode: string | null;
  readonly timeControl: TimeControlId;
  readonly createdAt: number;
  white: Seat;
  black: Seat | null;
  readonly spectators = new Map<string, Seat>();
  status: GameStatus;
  startedAt: number | null = null;
  endedAt: number | null = null;
  result: GameResult | null = null;
  drawOffer: PlayerColor | null = null;
  rematchWhite = false;
  rematchBlack = false;
  lastMove: { from: string; to: string } | null = null;
  readonly history: HistoryMove[] = [];
  readonly capturedByWhite: PieceSymbol[] = [];
  readonly capturedByBlack: PieceSymbol[] = [];
  readonly clock: Clock;
  private readonly chess = new Chess();

  constructor(opts: {
    white: Seat;
    timeControl: TimeControlId;
    invite?: boolean;
    now?: number;
    initialMs?: number;
    incrementMs?: number;
    fen?: string;
  }) {
    const now = opts.now ?? Date.now();
    const control = TIME_CONTROLS[opts.timeControl];
    this.id = createId("g");
    this.inviteCode = opts.invite ? createInviteCode() : null;
    this.timeControl = opts.timeControl;
    this.createdAt = now;
    this.white = opts.white;
    this.black = null;
    this.status = "waiting";
    this.clock = new Clock(opts.initialMs ?? control.initialMs, opts.incrementMs ?? control.incrementMs, now);
    if (opts.fen) this.chess.load(opts.fen);
  }

  fen(): string {
    return this.chess.fen();
  }

  turn(): PlayerColor {
    return colorFromTurn(this.chess.turn());
  }

  colorOf(playerId: string): PlayerColor | null {
    if (this.white.playerId === playerId) return "white";
    if (this.black?.playerId === playerId) return "black";
    return null;
  }

  roleOf(playerId: string): SeatRole | null {
    const color = this.colorOf(playerId);
    if (color) return color;
    if (this.spectators.has(playerId)) return "spectator";
    return null;
  }

  seatOf(playerId: string): Seat | null {
    if (this.white.playerId === playerId) return this.white;
    if (this.black?.playerId === playerId) return this.black;
    return this.spectators.get(playerId) ?? null;
  }

  addSpectator(seat: Seat): void {
    if (this.colorOf(seat.playerId)) return;
    this.spectators.set(seat.playerId, seat);
  }

  removeSpectator(playerId: string): void {
    this.spectators.delete(playerId);
  }

  sitBlack(seat: Seat, now = Date.now()): void {
    this.black = seat;
    this.status = "playing";
    this.startedAt = now;
    this.clock.start("white", now);
  }

  setConnected(playerId: string, connected: boolean): void {
    const seat = this.seatOf(playerId);
    if (seat) seat.connected = connected;
  }

  needsPromotion(from: string, to: string): boolean {
    const piece = this.chess.get(from as never);
    if (!piece || piece.type !== "p") return false;
    return to.endsWith("8") || to.endsWith("1");
  }

  applyMove(
    playerId: string,
    from: string,
    to: string,
    promotion: PromotionPiece | undefined,
    now = Date.now(),
  ): MoveAttempt {
    if (this.status !== "playing" || !this.black) {
      return { ok: false, code: "not_playing", message: "The game is not in progress." };
    }
    const color = this.colorOf(playerId);
    if (!color) {
      return { ok: false, code: "not_player", message: "Spectators cannot move." };
    }
    if (color !== this.turn()) {
      return { ok: false, code: "not_your_turn", message: "It is not your turn." };
    }
    if (this.needsPromotion(from, to) && !promotion) {
      return { ok: false, code: "promotion_required", message: "Choose a piece to promote to." };
    }

    try {
      const played = promotion ? this.chess.move({ from, to, promotion }) : this.chess.move({ from, to });
      this.lastMove = { from: played.from, to: played.to };
      const historyMove: HistoryMove = {
        san: played.san,
        from: played.from,
        to: played.to,
      };
      if (played.promotion && isPromotionPiece(played.promotion)) {
        historyMove.promotion = played.promotion;
      }
      if (played.captured) {
        historyMove.captured = played.captured;
        if (color === "white") this.capturedByWhite.push(played.captured);
        else this.capturedByBlack.push(played.captured);
      }
      this.history.push(historyMove);
    } catch {
      return { ok: false, code: "illegal_move", message: "That move is not legal." };
    }

    this.drawOffer = null;
    this.clock.onMove(color, now);
    this.finishIfOver(now);
    return { ok: true };
  }

  resign(playerId: string, now = Date.now()): MoveAttempt {
    if (this.status !== "playing") {
      return { ok: false, code: "not_playing", message: "The game is not in progress." };
    }
    const color = this.colorOf(playerId);
    if (!color) return { ok: false, code: "not_player", message: "Spectators cannot resign." };
    this.end(opponentOf(color), "resign", now);
    return { ok: true };
  }

  offerDraw(playerId: string): MoveAttempt {
    if (this.status !== "playing") {
      return { ok: false, code: "not_playing", message: "The game is not in progress." };
    }
    const color = this.colorOf(playerId);
    if (!color) return { ok: false, code: "not_player", message: "Spectators cannot offer a draw." };
    if (this.drawOffer === color) {
      return { ok: false, code: "draw_pending", message: "You already offered a draw." };
    }
    if (this.drawOffer && this.drawOffer !== color) {
      return this.acceptDraw(playerId);
    }
    this.drawOffer = color;
    return { ok: true };
  }

  acceptDraw(playerId: string, now = Date.now()): MoveAttempt {
    if (this.status !== "playing") {
      return { ok: false, code: "not_playing", message: "The game is not in progress." };
    }
    const color = this.colorOf(playerId);
    if (!color) return { ok: false, code: "not_player", message: "Spectators cannot accept a draw." };
    if (!this.drawOffer || this.drawOffer === color) {
      return { ok: false, code: "no_draw_offer", message: "There is no draw offer to accept." };
    }
    this.end(null, "draw_agreement", now);
    return { ok: true };
  }

  declineDraw(playerId: string): MoveAttempt {
    const color = this.colorOf(playerId);
    if (!color) return { ok: false, code: "not_player", message: "Spectators cannot decline a draw." };
    if (!this.drawOffer || this.drawOffer === color) {
      return { ok: false, code: "no_draw_offer", message: "There is no draw offer to decline." };
    }
    this.drawOffer = null;
    return { ok: true };
  }

  requestRematch(playerId: string): MoveAttempt {
    if (this.status !== "finished") {
      return { ok: false, code: "not_finished", message: "Rematch is available after the game ends." };
    }
    const color = this.colorOf(playerId);
    if (!color) return { ok: false, code: "not_player", message: "Spectators cannot request a rematch." };
    if (color === "white") this.rematchWhite = true;
    else this.rematchBlack = true;
    return { ok: true };
  }

  bothWantRematch(): boolean {
    return this.status === "finished" && this.rematchWhite && this.rematchBlack && this.black !== null;
  }

  flagIfTimedOut(now = Date.now()): boolean {
    if (this.status !== "playing") return false;
    const fallen = this.clock.flagFallen(now);
    if (!fallen) return false;
    this.end(opponentOf(fallen), "timeout", now);
    return true;
  }

  abandon(playerId: string, now = Date.now()): void {
    if (this.status === "finished") return;
    const color = this.colorOf(playerId);
    if (!color) {
      this.removeSpectator(playerId);
      return;
    }
    if (this.status === "waiting") {
      this.end(null, "aborted", now);
      return;
    }
    this.end(opponentOf(color), "abandonment", now);
  }

  abort(now = Date.now()): void {
    if (this.status === "finished") return;
    this.end(null, "aborted", now);
  }

  snapshotFor(playerId: string, now = Date.now()): GameState {
    const you = this.roleOf(playerId) ?? "spectator";
    return {
      gameId: this.id,
      inviteCode: this.inviteCode,
      status: this.status,
      fen: this.chess.fen(),
      turn: this.turn(),
      you,
      white: seatPublic(this.white),
      black: this.black ? seatPublic(this.black) : null,
      clocks: this.clock.snapshot(now),
      timeControl: this.timeControl,
      history: this.history.map((move) => ({ ...move })),
      lastMove: this.lastMove ? { ...this.lastMove } : null,
      drawOffer: this.drawOffer,
      rematch: { white: this.rematchWhite, black: this.rematchBlack },
      result: this.result,
      capturedByWhite: [...this.capturedByWhite],
      capturedByBlack: [...this.capturedByBlack],
      inCheck: this.chess.isCheck(),
      startedAt: this.startedAt,
      endedAt: this.endedAt,
      spectatorCount: this.spectators.size,
    };
  }

  pgn(): string {
    return this.chess.pgn();
  }

  private finishIfOver(now: number): void {
    if (!this.chess.isGameOver()) return;
    if (this.chess.isCheckmate()) {
      this.end(opponentOf(this.turn()), "checkmate", now);
      return;
    }
    if (this.chess.isStalemate()) {
      this.end(null, "stalemate", now);
      return;
    }
    if (this.chess.isThreefoldRepetition()) {
      this.end(null, "threefold", now);
      return;
    }
    if (this.chess.isDrawByFiftyMoves()) {
      this.end(null, "fifty_move", now);
      return;
    }
    if (this.chess.isInsufficientMaterial()) {
      this.end(null, "insufficient_material", now);
      return;
    }
    this.end(null, "stalemate", now);
  }

  private end(winner: PlayerColor | null, reason: GameOverReason, now: number): void {
    this.status = "finished";
    this.result = { winner, reason };
    this.endedAt = now;
    this.drawOffer = null;
    this.clock.pause(now);
  }
}

function isPromotionPiece(value: string): value is PromotionPiece {
  return value === "q" || value === "r" || value === "b" || value === "n";
}

function seatPublic(seat: Seat): { name: string; connected: boolean; rating?: number; username?: string } {
  return {
    name: seat.name,
    connected: seat.connected,
    ...(seat.rating !== undefined ? { rating: seat.rating } : {}),
    ...(seat.username ? { username: seat.username } : {}),
  };
}
