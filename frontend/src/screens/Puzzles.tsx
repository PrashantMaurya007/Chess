import { Chess } from "chess.js";
import { useEffect, useState } from "react";
import { api } from "../lib/api";

type Puzzle = { id: string; fen: string; moves: string[]; rating: number; themes: string[] };

export function Puzzles() {
  const [puzzle, setPuzzle] = useState<Puzzle | null>(null);
  const [streak, setStreak] = useState(0);
  const [status, setStatus] = useState("Find the best move.");
  const [fen, setFen] = useState("");

  useEffect(() => {
    void api<{ puzzle: Puzzle; streak: number; solved: boolean }>("/api/puzzles/today").then((body) => {
      setPuzzle(body.puzzle);
      setFen(body.puzzle.fen);
      setStreak(body.streak);
      if (body.solved) setStatus("Already solved today.");
    });
  }, []);

  if (!puzzle) return <main className="page"><p className="muted">Loading puzzle…</p></main>;

  const chess = new Chess(fen || puzzle.fen);

  return (
    <main className="page">
      <h1>Daily puzzle</h1>
      <p className="muted">
        Rating {puzzle.rating} · streak {streak} · {puzzle.themes.join(", ")}
      </p>
      <p>{status}</p>
      <div className="board puzzle-board">
        {chess.board().flatMap((row, rank) =>
          row.map((piece, file) => {
            const square = `${"abcdefgh"[file]}${8 - rank}`;
            return (
              <button
                key={square}
                type="button"
                className={`square ${(rank + file) % 2 === 0 ? "light" : "dark"}`}
                onClick={() => {
                  const expected = puzzle.moves[0]!;
                  if (square !== expected.slice(2, 4) && square !== expected.slice(0, 2)) return;
                  if (square === expected.slice(0, 2)) {
                    setStatus(`Move the piece on ${square}.`);
                    return;
                  }
                  try {
                    chess.move({ from: expected.slice(0, 2), to: expected.slice(2, 4) });
                    setFen(chess.fen());
                    setStatus("Solved.");
                    void api("/api/puzzles/today/complete", { method: "POST", body: "{}" }).catch(() => undefined);
                  } catch {
                    setStatus("Not that move.");
                  }
                }}
              >
                {piece ? piece.type : ""}
              </button>
            );
          }),
        )}
      </div>
      <p className="muted">Click the from-square, then the to-square of the solution.</p>
    </main>
  );
}
