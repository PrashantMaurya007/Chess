import { Chess } from "chess.js";
import { useMemo, useState } from "react";
import { LocalBoard, PromotionPicker } from "../components/LocalBoard";
import { analyzeFen, ENGINE_LEVELS } from "../lib/engine";
import type { PromotionPiece } from "../../../shared/protocol";

export function Computer() {
  const [chess] = useState(() => new Chess());
  const [fen, setFen] = useState(chess.fen());
  const [level, setLevel] = useState<(typeof ENGINE_LEVELS)[number]["id"]>("medium");
  const [playerColor, setPlayerColor] = useState<"w" | "b">("w");
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [pending, setPending] = useState<{ from: string; to: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [lastMove, setLastMove] = useState<{ from: string; to: string } | null>(null);
  const depth = ENGINE_LEVELS.find((item) => item.id === level)?.depth ?? 6;
  const view = useMemo(() => new Chess(fen), [fen]);
  const playerTurn = view.turn() === playerColor && !view.isGameOver() && !busy;

  const legalTargets = useMemo(() => {
    if (!selected) return new Set<string>();
    return new Set(view.moves({ square: selected as never, verbose: true }).map((move) => move.to));
  }, [selected, view]);

  async function playEngine() {
    setBusy(true);
    setError(null);
    try {
      const line = await analyzeFen(chess.fen(), depth);
      if (!line.bestMove) return;
      const played = chess.move({
        from: line.bestMove.slice(0, 2),
        to: line.bestMove.slice(2, 4),
        promotion: line.bestMove[4],
      });
      setLastMove({ from: played.from, to: played.to });
      setFen(chess.fen());
    } catch (err) {
      setError(err instanceof Error ? err.message : "The computer could not move.");
    } finally {
      setBusy(false);
    }
  }

  function applyPlayerMove(from: string, to: string, promotion?: PromotionPiece) {
    const played = chess.move({ from, to, promotion });
    setLastMove({ from: played.from, to: played.to });
    setFen(chess.fen());
    setSelected(null);
    setPending(null);
    if (!chess.isGameOver()) void playEngine();
  }

  function onSquare(square: string) {
    if (!playerTurn) return;
    const piece = view.get(square as never);
    if (!selected) {
      if (piece && piece.color === playerColor) setSelected(square);
      return;
    }
    if (square === selected) {
      setSelected(null);
      return;
    }
    if (piece && piece.color === playerColor) {
      setSelected(square);
      return;
    }
    if (!legalTargets.has(square)) {
      setSelected(null);
      return;
    }
    const moving = view.get(selected as never);
    if (moving?.type === "p" && (square.endsWith("8") || square.endsWith("1"))) {
      setPending({ from: selected, to: square });
      return;
    }
    try {
      applyPlayerMove(selected, square);
    } catch {
      setSelected(null);
    }
  }

  function reset(color: "w" | "b" = playerColor) {
    chess.reset();
    setFen(chess.fen());
    setSelected(null);
    setPending(null);
    setLastMove(null);
    setError(null);
    setPlayerColor(color);
    if (color === "b") void playEngine();
  }

  const status = view.isCheckmate()
    ? view.turn() === playerColor
      ? "Checkmate. The computer wins."
      : "Checkmate. You win."
    : view.isDraw()
      ? "Draw."
      : busy
        ? "Stockfish is thinking…"
        : view.isCheck()
          ? "Check."
          : playerTurn
            ? "Your move."
            : "Waiting.";

  return (
    <main className="page computer-page">
      <h1>Play the computer</h1>
      <div className="tc-row">
        {ENGINE_LEVELS.map((item) => (
          <button key={item.id} type="button" className={level === item.id ? "chip active" : "chip"} onClick={() => setLevel(item.id)}>
            {item.label}
          </button>
        ))}
      </div>
      <div className="computer-layout">
        <div className="board-wrap">
          <LocalBoard
            fen={fen}
            flipped={playerColor === "b"}
            selected={selected}
            legalTargets={legalTargets}
            lastMove={lastMove}
            interactive={playerTurn}
            onSquare={onSquare}
          />
          {pending && (
            <PromotionPicker
              color={playerColor}
              onPick={(piece) => applyPlayerMove(pending.from, pending.to, piece)}
            />
          )}
        </div>
        <aside className="panel tight">
          <h2>Game</h2>
          <p>{status}</p>
          {error && <p className="banner warn">{error}</p>}
          <div className="actions wrap">
            <button type="button" className={playerColor === "w" ? "chip active" : "chip"} onClick={() => reset("w")}>
              Play White
            </button>
            <button type="button" className={playerColor === "b" ? "chip active" : "chip"} onClick={() => reset("b")}>
              Play Black
            </button>
            <button
              type="button"
              className="ghost"
              disabled={busy || chess.history().length === 0}
              onClick={() => {
                chess.undo();
                if (chess.turn() !== playerColor) chess.undo();
                setFen(chess.fen());
                setSelected(null);
                setLastMove(null);
              }}
            >
              Undo
            </button>
            <button type="button" className="secondary" onClick={() => reset()}>
              New game
            </button>
          </div>
          <ol className="moves-plain">
            {chess.history().map((san, index) => (
              <li key={`${san}-${index}`}>
                {index % 2 === 0 ? `${index / 2 + 1}.` : `${Math.floor(index / 2) + 1}...`} {san}
              </li>
            ))}
          </ol>
        </aside>
      </div>
    </main>
  );
}
