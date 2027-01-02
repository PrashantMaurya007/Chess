import { Chess } from "chess.js";
import { useEffect, useMemo, useState } from "react";
import { useParams } from "react-router-dom";
import { LocalBoard } from "../components/LocalBoard";
import { api } from "../lib/api";
import { analyzeFen } from "../lib/engine";

export function Replay() {
  const { id = "" } = useParams();
  const [pgn, setPgn] = useState("");
  const [ply, setPly] = useState(0);
  const [evalText, setEvalText] = useState("—");
  const [best, setBest] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const moves = useMemo(() => {
    const chess = new Chess();
    try {
      chess.loadPgn(pgn);
    } catch {
      return [];
    }
    return chess.history({ verbose: true });
  }, [pgn]);

  const position = useMemo(() => {
    const chess = new Chess();
    for (const move of moves.slice(0, ply)) chess.move(move.san);
    const last = moves[ply - 1];
    return { fen: chess.fen(), lastMove: last ? { from: last.from, to: last.to } : null };
  }, [moves, ply]);

  useEffect(() => {
    void api<{ game: { pgn: string } }>(`/api/games/${id}`)
      .then((body) => setPgn(body.game.pgn))
      .catch((err: unknown) => setError(err instanceof Error ? err.message : "Game not found"));
  }, [id]);

  useEffect(() => {
    if (!pgn) return;
    void analyzeFen(position.fen, 8)
      .then((line) => {
        setBest(line.bestMove);
        if (line.mate) setEvalText(`Mate in ${line.mate}`);
        else if (line.scoreCp !== null) setEvalText((line.scoreCp / 100).toFixed(2));
      })
      .catch(() => setEvalText("Engine unavailable"));
  }, [pgn, position.fen]);

  return (
    <main className="page">
      <h1>Replay</h1>
      {error && <p className="banner warn">{error}</p>}
      <div className="eval-bar" aria-label="Engine evaluation">
        Evaluation {evalText}
      </div>
      <p className="muted">Best move: {best ?? "—"}</p>
      <LocalBoard fen={position.fen} lastMove={position.lastMove} interactive={false} />
      <div className="actions wrap">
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
      <ol className="panel moves-plain">
        {moves.map((move, index) => (
          <li key={`${move.san}-${index}`}>
            <button type="button" className={ply === index + 1 ? "chip active" : "ghost"} onClick={() => setPly(index + 1)}>
              {move.san}
            </button>
          </li>
        ))}
      </ol>
    </main>
  );
}
