import { Chess } from "chess.js";
import { useEffect, useMemo, useState } from "react";
import { LocalBoard } from "../components/LocalBoard";
import { api } from "../lib/api";

type Puzzle = { id: string; fen: string; moves: string[]; rating: number; themes: string[] };

export function Puzzles() {
  const [puzzle, setPuzzle] = useState<Puzzle | null>(null);
  const [streak, setStreak] = useState(0);
  const [status, setStatus] = useState("Find the best move.");
  const [fen, setFen] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [solved, setSolved] = useState(false);

  useEffect(() => {
    void api<{ puzzle: Puzzle; streak: number; solved: boolean }>("/api/puzzles/today").then((body) => {
      setPuzzle(body.puzzle);
      setFen(body.puzzle.fen);
      setStreak(body.streak);
      setSolved(body.solved);
      if (body.solved) setStatus("Already solved today.");
    });
  }, []);

  const view = useMemo(() => (fen ? new Chess(fen) : null), [fen]);
  const legalTargets = useMemo(() => {
    if (!selected || !view) return new Set<string>();
    return new Set(view.moves({ square: selected as never, verbose: true }).map((move) => move.to));
  }, [selected, view]);

  if (!puzzle || !view) return <main className="page"><p className="muted">Loading puzzle…</p></main>;

  return (
    <main className="page">
      <h1>Daily puzzle</h1>
      <p className="muted">
        Rating {puzzle.rating} · streak {streak} · {puzzle.themes.join(", ")}
      </p>
      <p>{status}</p>
      <div className="puzzle-board">
        <LocalBoard
          fen={fen}
          flipped={view.turn() === "b"}
          selected={selected}
          legalTargets={legalTargets}
          interactive={!solved}
          onSquare={(square) => {
            const piece = view.get(square as never);
            if (!selected) {
              if (piece && piece.color === view.turn()) setSelected(square);
              return;
            }
            const expected = puzzle.moves[0]!;
            const uci = `${selected}${square}`;
            if (uci !== expected.slice(0, 4)) {
              setStatus("Not the puzzle move. Try again.");
              setSelected(piece && piece.color === view.turn() ? square : null);
              return;
            }
            const next = new Chess(fen);
            next.move({ from: selected, to: square, promotion: expected[4] });
            setFen(next.fen());
            setSelected(null);
            setSolved(true);
            setStatus("Solved.");
            void api("/api/puzzles/today/complete", { method: "POST", body: "{}" }).catch(() => undefined);
          }}
        />
      </div>
      <p className="muted">Select a piece, then its destination. The board shows legal moves.</p>
    </main>
  );
}
