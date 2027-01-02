import type { PieceSymbol } from "../../../shared/protocol";

const WHITE: Record<PieceSymbol, string> = {
  k: "/K%20copy.png",
  q: "/Q%20copy.png",
  r: "/R%20copy.png",
  b: "/B%20copy.png",
  n: "/N%20copy.png",
  p: "/P%20copy.png",
};

const BLACK: Record<PieceSymbol, string> = {
  k: "/k.png",
  q: "/q.png",
  r: "/r.png",
  b: "/b.png",
  n: "/n.png",
  p: "/p.png",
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
