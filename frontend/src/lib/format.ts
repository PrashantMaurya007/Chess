import type { GameOverReason, GameResult, PieceSymbol, PlayerColor } from "../../../shared/protocol";

export function formatClock(ms: number): string {
  const clamped = Math.max(0, ms);
  const totalSeconds = Math.ceil(clamped / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  if (clamped < 10_000) {
    const tenths = Math.floor((clamped % 1000) / 100);
    return `${minutes}:${seconds.toString().padStart(2, "0")}.${tenths}`;
  }
  return `${minutes}:${seconds.toString().padStart(2, "0")}`;
}

export function resultText(result: GameResult, you: PlayerColor | "spectator"): string {
  const reason = reasonText(result.reason);
  if (!result.winner) return `Draw · ${reason}`;
  if (you === "spectator") return `${capitalize(result.winner)} wins · ${reason}`;
  return result.winner === you ? `You won · ${reason}` : `You lost · ${reason}`;
}

export function reasonText(reason: GameOverReason): string {
  switch (reason) {
    case "checkmate":
      return "checkmate";
    case "stalemate":
      return "stalemate";
    case "threefold":
      return "threefold repetition";
    case "fifty_move":
      return "fifty-move rule";
    case "insufficient_material":
      return "insufficient material";
    case "timeout":
      return "timeout";
    case "resign":
      return "resignation";
    case "draw_agreement":
      return "draw agreed";
    case "abandonment":
      return "abandonment";
    case "aborted":
      return "game aborted";
  }
}

export function pieceGlyph(color: "w" | "b", type: PieceSymbol): string {
  const white: Record<PieceSymbol, string> = { k: "♔", q: "♕", r: "♖", b: "♗", n: "♘", p: "♙" };
  const black: Record<PieceSymbol, string> = { k: "♚", q: "♛", r: "♜", b: "♝", n: "♞", p: "♟" };
  return color === "w" ? white[type] : black[type];
}

function capitalize(value: string): string {
  return value.slice(0, 1).toUpperCase() + value.slice(1);
}
