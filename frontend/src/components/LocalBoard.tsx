import { Chess } from "chess.js";
import type { PieceSymbol, PromotionPiece } from "../../../shared/protocol";
import { Piece } from "./Piece";

const FILES = ["a", "b", "c", "d", "e", "f", "g", "h"] as const;

export function LocalBoard({
  fen,
  flipped = false,
  selected,
  legalTargets,
  lastMove,
  interactive = true,
  onSquare,
}: {
  fen: string;
  flipped?: boolean;
  selected?: string | null;
  legalTargets?: Set<string>;
  lastMove?: { from: string; to: string } | null;
  interactive?: boolean;
  onSquare?: (square: string) => void;
}) {
  const chess = new Chess(fen);
  const board = chess.board();
  const ranks = flipped ? [0, 1, 2, 3, 4, 5, 6, 7] : [7, 6, 5, 4, 3, 2, 1, 0];
  const files = flipped ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];
  const turn = chess.turn();
  const inCheck = chess.isCheck();

  return (
    <div className="board" role="grid" aria-label="Chess board">
      {ranks.map((rank) =>
        files.map((file) => {
          const square = `${FILES[file]}${rank + 1}`;
          const piece = board[7 - rank]?.[file] ?? null;
          const dark = (file + rank) % 2 === 0;
          const isCheck = inCheck && piece?.type === "k" && piece.color === turn;
          return (
            <button
              key={square}
              type="button"
              data-square={square}
              disabled={!interactive}
              className={[
                "square",
                dark ? "dark" : "light",
                selected === square ? "selected" : "",
                lastMove?.from === square || lastMove?.to === square ? "last" : "",
                isCheck ? "check" : "",
              ].join(" ")}
              onClick={() => onSquare?.(square)}
            >
              {file === (flipped ? 7 : 0) && <span className="coord rank">{rank + 1}</span>}
              {rank === (flipped ? 7 : 0) && <span className="coord file">{FILES[file]}</span>}
              {legalTargets?.has(square) && <span className={`hint ${piece ? "capture" : ""}`} />}
              {piece && <Piece color={piece.color} type={piece.type as PieceSymbol} />}
            </button>
          );
        }),
      )}
    </div>
  );
}

export function PromotionPicker({
  color,
  onPick,
}: {
  color: "w" | "b";
  onPick: (piece: PromotionPiece) => void;
}) {
  return (
    <div className="promo-backdrop">
      <div className="promo-card">
        <p>Promote pawn</p>
        <div className="promo-row">
          {(["q", "r", "b", "n"] as PromotionPiece[]).map((piece) => (
            <button key={piece} type="button" className="promo-btn" onClick={() => onPick(piece)}>
              <Piece color={color} type={piece} />
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
