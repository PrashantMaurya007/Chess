import type { PieceSymbol } from "../../../shared/protocol";

const WHITE: Record<PieceSymbol, string> = {
  k: "/pieces/wK.svg",
  q: "/pieces/wQ.svg",
  r: "/pieces/wR.svg",
  b: "/pieces/wB.svg",
  n: "/pieces/wN.svg",
  p: "/pieces/wP.svg",
};

const BLACK: Record<PieceSymbol, string> = {
  k: "/pieces/bK.svg",
  q: "/pieces/bQ.svg",
  r: "/pieces/bR.svg",
  b: "/pieces/bB.svg",
  n: "/pieces/bN.svg",
  p: "/pieces/bP.svg",
};

const NAMES: Record<PieceSymbol, string> = {
  k: "king",
  q: "queen",
  r: "rook",
  b: "bishop",
  n: "knight",
  p: "pawn",
};

export function Piece({ color, type }: { color: "w" | "b"; type: PieceSymbol }) {
  const src = color === "w" ? WHITE[type] : BLACK[type];
  return <img className="piece-img" src={src} alt={`${color === "w" ? "White" : "Black"} ${NAMES[type]}`} draggable={false} />;
}
