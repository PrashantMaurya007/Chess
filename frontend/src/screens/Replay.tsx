import { Chess } from "chess.js";
import { useEffect, useMemo, useState } from "react";
import { useParams } from "react-router-dom";
import { api } from "../lib/api";
import { analyzeFen } from "../lib/engine";

export function Replay() {
  const { id = "" } = useParams();
  const [pgn, setPgn] = useState("");
  const [ply, setPly] = useState(0);
  const [evalText, setEvalText] = useState("—");
  const [best, setBest] = useState<string | null>(null);
  const moves = useMemo(() => {
    const chess = new Chess();
    try {
      chess.loadPgn(pgn);
    } catch {
      return [];
    }
    return chess.history();
  }, [pgn]);

  const fen = useMemo(() => {
    const chess = new Chess();
    for (const san of moves.slice(0, ply)) chess.move(san);
    return chess.fen();
  }, [moves, ply]);

  useEffect(() => {
    void api<{ game: { pgn: string } }>(`/api/games/${id}`).then((body) => setPgn(body.game.pgn));
  }, [id]);

  useEffect(() => {
    if (!fen) return;
    void analyzeFen(fen, 8)
      .then((line) => {
        setBest(line.bestMove);
        if (line.mate) setEvalText(`Mate in ${line.mate}`);
        else if (line.scoreCp !== null) setEvalText((line.scoreCp / 100).toFixed(2));
      })
      .catch(() => setEvalText("Engine unavailable"));
  }, [fen]);

  const board = new Chess(fen);

  return (
    <main className="page">
      <h1>Replay</h1>
      <div className="eval-bar" aria-label="Engine evaluation">
        {evalText}
      </div>
      <p className="muted">Best move: {best ?? "—"}</p>
      <div className="board puzzle-board">
        {board.board().flatMap((row, rank) =>
          row.map((piece, file) => (
            <div key={`${rank}-${file}`} className={`square ${(rank + file) % 2 === 0 ? "light" : "dark"}`}>
              {piece ? piece.type : ""}
            </div>
          )),
        )}
      </div>
      <div className="actions">
        <button type="button" className="ghost" onClick={() => setPly(0)}>
          Start
        </button>
        <button type="button" className="ghost" onClick={() => setPly((value) => Math.max(0, value - 1))}>
          Prev
        </button>
        <button type="button" className="ghost" onClick={() => setPly((value) => Math.min(moves.length, value + 1))}>
          Next
        </button>
        <button type="button" className="secondary" onClick={() => void navigator.clipboard.writeText(pgn)}>
          Copy PGN
        </button>
        <a className="ghost" href={`/api/games/${id}/pgn`}>
          Download PGN
        </a>
        <button type="button" className="ghost" onClick={() => void navigator.clipboard.writeText(window.location.href)}>
          Copy replay link
        </button>
      </div>
      <ol className="panel">
        {moves.map((san, index) => (
          <li key={`${san}-${index}`}>
            <button type="button" className="ghost" onClick={() => setPly(index + 1)}>
              {san}
            </button>
          </li>
        ))}
      </ol>
    </main>
  );
}
