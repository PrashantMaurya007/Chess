import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { TIME_CONTROL_IDS, TIME_CONTROLS, type TimeControlId } from "../../../shared/protocol";
import { useChess } from "../hooks/useChess";

export function Landing() {
  const chess = useChess();
  const navigate = useNavigate();
  const params = useParams();
  const [timeControl, setTimeControl] = useState<TimeControlId>("5+0");
  const [joinCode, setJoinCode] = useState(params.code ?? "");
  const inviteFromUrl = params.code?.toUpperCase() ?? "";

  useEffect(() => {
    if (chess.game && chess.game.status !== "finished") navigate(`/game/${chess.game.gameId}`);
  }, [chess.game, navigate]);

  useEffect(() => {
    if (!chess.connected) return;
    chess.send({ type: "list_games" });
    const id = window.setInterval(() => chess.send({ type: "list_games" }), 4_000);
    return () => window.clearInterval(id);
  }, [chess.connected, chess.send]);

  useEffect(() => {
    if (inviteFromUrl && chess.connected && chess.name.trim().length >= 2) {
      chess.send({ type: "join_game", code: inviteFromUrl });
    }
  }, [inviteFromUrl, chess.connected, chess.name, chess.send]);

  const ready = chess.connected && chess.name.trim().length >= 2;

  return (
    <main className="page lobby">
      <header className="hero">
        <p className="eyebrow">Live multiplayer</p>
        <h1>Chess</h1>
        <p className="lede">
          Play a stranger, invite a friend, or watch a live board. The server checks every move, runs the clocks, and
          lets you reconnect if the tab drops.
        </p>
      </header>

      <section className="panel">
        <label className="field">
          Display name
          <input
            value={chess.name}
            maxLength={20}
            placeholder="Your name"
            onChange={(event) => chess.setName(event.target.value)}
          />
        </label>

        <div className="tc-row" role="radiogroup" aria-label="Time control">
          {TIME_CONTROL_IDS.map((id) => (
            <button
              key={id}
              type="button"
              className={timeControl === id ? "chip active" : "chip"}
              onClick={() => setTimeControl(id)}
            >
              {TIME_CONTROLS[id].label}
            </button>
          ))}
        </div>

        <div className="actions">
          <button
            type="button"
            className="primary"
            disabled={!ready || Boolean(chess.queued)}
            onClick={() => chess.send({ type: "queue", timeControl })}
          >
            {chess.queued ? `Searching ${chess.queued}…` : "Play random opponent"}
          </button>
          {chess.queued && (
            <button type="button" className="ghost" onClick={() => chess.send({ type: "cancel_queue" })}>
              Cancel search
            </button>
          )}
          <button
            type="button"
            className="secondary"
            disabled={!ready}
            onClick={() => chess.send({ type: "create_game", timeControl })}
          >
            Create private game
          </button>
        </div>

        <form
          className="join-row"
          onSubmit={(event) => {
            event.preventDefault();
            chess.send({ type: "join_game", code: joinCode });
          }}
        >
          <input
            value={joinCode}
            maxLength={6}
            placeholder="Invite code"
            onChange={(event) => setJoinCode(event.target.value.toUpperCase())}
          />
          <button type="submit" className="secondary" disabled={!ready || joinCode.trim().length !== 6}>
            Join
          </button>
        </form>

        <p className="status-line">
          {chess.connected ? "Connected" : "Reconnecting…"}
          {chess.error ? ` · ${chess.error}` : ""}
        </p>
      </section>

      <section className="panel">
        <div className="panel-head">
          <h2>Live games</h2>
          <button type="button" className="ghost" onClick={() => chess.send({ type: "list_games" })}>
            Refresh
          </button>
        </div>
        {chess.liveGames.length === 0 ? (
          <p className="muted">No games in progress. Start one and it will show up here.</p>
        ) : (
          <ul className="live-list">
            {chess.liveGames.map((game) => (
              <li key={game.gameId}>
                <div>
                  <strong>
                    {game.white} vs {game.black}
                  </strong>
                  <span>
                    {game.timeControl} · {game.moveCount} moves · {game.spectatorCount} watching
                  </span>
                </div>
                <button type="button" className="ghost" onClick={() => chess.send({ type: "spectate", gameId: game.gameId })}>
                  Watch
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
