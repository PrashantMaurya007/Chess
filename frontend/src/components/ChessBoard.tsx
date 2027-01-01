import { Chess, type Square } from "chess.js";
import { useMemo, useState } from "react";
import type { GameState, PromotionPiece } from "../../../shared/protocol";
import { pieceGlyph } from "../lib/format";

type Props = {
  game: GameState;
  flipped: boolean;
  canMove: boolean;
  onMove: (from: string, to: string, promotion?: PromotionPiece) => void;
};

const FILES = ["a", "b", "c", "d", "e", "f", "g", "h"] as const;

export function ChessBoard({ game, flipped, canMove, onMove }: Props) {
  const chess = useMemo(() => new Chess(game.fen), [game.fen]);
  const [selected, setSelected] = useState<Square | null>(null);
  const [pending, setPending] = useState<{ from: Square; to: Square } | null>(null);

  const board = chess.board();
  const ranks = flipped ? [0, 1, 2, 3, 4, 5, 6, 7] : [7, 6, 5, 4, 3, 2, 1, 0];
  const files = flipped ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];

  const legal = selected ? chess.moves({ square: selected, verbose: true }) : [];
  const legalTargets = new Set(legal.map((move) => move.to));

  function squareAt(file: number, rank: number): Square {
    return `${FILES[file]}${rank + 1}` as Square;
  }

  function handleSquare(square: Square) {
    if (!canMove) return;
    const piece = chess.get(square);
    if (!selected) {
      if (piece && ((game.you === "white" && piece.color === "w") || (game.you === "black" && piece.color === "b"))) {
        setSelected(square);
      }
      return;
    }
    if (square === selected) {
      setSelected(null);
      return;
    }
    if (piece && ((game.you === "white" && piece.color === "w") || (game.you === "black" && piece.color === "b"))) {
      setSelected(square);
      return;
    }
    const moves = chess.moves({ square: selected, verbose: true }).filter((move) => move.to === square);
    if (moves.length === 0) {
      setSelected(null);
      return;
    }
    if (moves.some((move) => move.promotion)) {
      setPending({ from: selected, to: square });
      return;
    }
    onMove(selected, square);
    setSelected(null);
  }

  return (
    <div className="board-wrap">
      <div className="board" role="grid" aria-label="Chess board">
        {ranks.map((rank) =>
          files.map((file) => {
            const square = squareAt(file, rank);
            const piece = board[7 - rank]?.[file] ?? null;
            const dark = (file + rank) % 2 === 0;
            const isSelected = selected === square;
            const isLast = game.lastMove?.from === square || game.lastMove?.to === square;
            const isLegal = legalTargets.has(square);
            const isCheck =
              game.inCheck &&
              piece?.type === "k" &&
              ((game.turn === "white" && piece.color === "w") || (game.turn === "black" && piece.color === "b"));
            return (
              <button
                key={square}
                type="button"
                data-square={square}
                className={[
                  "square",
                  dark ? "dark" : "light",
                  isSelected ? "selected" : "",
                  isLast ? "last" : "",
                  isCheck ? "check" : "",
                ].join(" ")}
                onClick={() => handleSquare(square)}
              >
                {file === (flipped ? 7 : 0) && <span className="coord rank">{rank + 1}</span>}
                {rank === (flipped ? 7 : 0) && <span className="coord file">{FILES[file]}</span>}
                {isLegal && <span className={`hint ${piece ? "capture" : ""}`} />}
                {piece && (
                  <span className={`piece ${piece.color === "w" ? "white" : "black"}`}>
                    {pieceGlyph(piece.color, piece.type)}
                  </span>
                )}
              </button>
            );
          }),
        )}
      </div>
      {pending && (
        <div className="promo-backdrop">
          <div className="promo-card">
            <p>Promote pawn</p>
            <div className="promo-row">
              {(["q", "r", "b", "n"] as PromotionPiece[]).map((piece) => (
                <button
                  key={piece}
                  type="button"
                  className="promo-btn"
                  onClick={() => {
                    onMove(pending.from, pending.to, piece);
                    setPending(null);
                    setSelected(null);
                  }}
                >
                  {pieceGlyph(game.you === "black" ? "b" : "w", piece)}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
