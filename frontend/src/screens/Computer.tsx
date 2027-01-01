import { Chess } from "chess.js";
import { useState } from "react";
import { analyzeFen, ENGINE_LEVELS } from "../lib/engine";

export function Computer() {
  const [chess] = useState(() => new Chess());
  const [fen, setFen] = useState(chess.fen());
  const [level, setLevel] = useState<(typeof ENGINE_LEVELS)[number]["id"]>("medium");
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const depth = ENGINE_LEVELS.find((item) => item.id === level)?.depth ?? 6;
  const board = new Chess(fen);

  async function playEngine() {
    setBusy(true);
    try {
      const line = await analyzeFen(chess.fen(), depth);
      if (line.bestMove) {
        chess.move({
          from: line.bestMove.slice(0, 2),
          to: line.bestMove.slice(2, 4),
          promotion: line.bestMove[4],
        });
        setFen(chess.fen());
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="page">
      <h1>Play the computer</h1>
      <div className="tc-row">
        {ENGINE_LEVELS.map((item) => (
          <button key={item.id} type="button" className={level === item.id ? "chip active" : "chip"} onClick={() => setLevel(item.id)}>
            {item.label}
          </button>
        ))}
      </div>
      <div className="board puzzle-board">
        {board.board().flatMap((row, rank) =>
          row.map((piece, file) => {
            const square = `${"abcdefgh"[file]}${8 - rank}`;
            return (
              <button
                key={square}
                type="button"
                className={`square ${(rank + file) % 2 === 0 ? "light" : "dark"}`}
                disabled={busy || chess.turn() !== "w"}
                onClick={() => {
                  if (!selected) {
                    setSelected(square);
                    return;
                  }
                  try {
                    chess.move({ from: selected, to: square, promotion: "q" });
                    setFen(chess.fen());
                    setSelected(null);
                    if (!chess.isGameOver()) void playEngine();
                  } catch {
                    setSelected(square);
                  }
                }}
              >
                {piece ? `${piece.color}${piece.type}` : ""}
              </button>
            );
          }),
        )}
      </div>
      <p className="muted">{busy ? "Stockfish is thinking…" : chess.isGameOver() ? "Game over." : "You are White."}</p>
      <button
        type="button"
        className="ghost"
        onClick={() => {
          chess.reset();
          setFen(chess.fen());
        }}
      >
        New game
      </button>
    </main>
  );
}
