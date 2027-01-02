import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ChessBoard } from "../components/ChessBoard";
import { ClockFace } from "../components/ClockFace";
import { resultText } from "../lib/format";
import { Piece } from "../components/Piece";
import type { PieceSymbol } from "../../../shared/protocol";
import { useChess } from "../hooks/useChess";

export function GameScreen() {
  const chess = useChess();
  const navigate = useNavigate();
  const { id } = useParams();
  const watching = window.location.pathname.startsWith("/watch/");
  const [flippedManual, setFlippedManual] = useState<boolean | null>(null);
  const [chatText, setChatText] = useState("");
  const game = chess.game;

  useEffect(() => {
    if (!game && chess.connected && id && watching) {
      chess.send({ type: "spectate", gameId: id });
    }
  }, [game, chess.connected, chess.send, id, watching]);

  useEffect(() => {
    if (!game && !id) navigate("/play");
  }, [game, id, navigate]);

  useEffect(() => {
    if (game || watching || !chess.connected) return;
    const timer = window.setTimeout(() => {
      if (!chess.game) navigate("/play");
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [game, watching, chess.connected, chess.game, navigate]);

  const flipped = flippedManual ?? game?.you === "black";
  const canMove = Boolean(
    game && game.status === "playing" && (game.you === "white" || game.you === "black") && game.you === game.turn,
  );

  const topColor = flipped ? "white" : "black";
  const bottomColor = flipped ? "black" : "white";

  const capturedTop = topColor === "white" ? game?.capturedByBlack : game?.capturedByWhite;
  const capturedBottom = bottomColor === "white" ? game?.capturedByBlack : game?.capturedByWhite;

  const inviteUrl = useMemo(() => {
    if (!game?.inviteCode) return "";
    return `${window.location.origin}/invite/${game.inviteCode}`;
  }, [game?.inviteCode]);

  if (!game) {
    return (
      <main className="page">
        <p className="muted">Loading game…</p>
        <Link to="/play">Back to lobby</Link>
      </main>
    );
  }

  const opponentDisconnected =
    game.status === "playing" &&
    ((game.you === "white" && game.black && !game.black.connected) ||
      (game.you === "black" && !game.white.connected));

  return (
    <main className="page game-page">
      <header className="game-top">
        <Link
          to="/"
          className="brand"
          onClick={() => chess.leaveGame()}
        >
          Chess
        </Link>
        <div className="game-meta">
          <span>{game.timeControl}</span>
          <span>{game.you === "spectator" ? `Spectating · ${game.spectatorCount}` : `You are ${game.you}`}</span>
          <button
            type="button"
            className="ghost"
            onClick={() => navigator.clipboard.writeText(`${window.location.origin}/watch/${game.gameId}`)}
          >
            Copy watch link
          </button>
          <button type="button" className="ghost" onClick={() => setFlippedManual(!flipped)}>
            Flip board
          </button>
          <button type="button" className="ghost" onClick={() => chess.setSoundOn(!chess.soundOn)}>
            Sound {chess.soundOn ? "on" : "off"}
          </button>
        </div>
      </header>

      {game.status === "waiting" && game.inviteCode && (
        <section className="banner">
          <div>
            <strong>Waiting for opponent</strong>
            <p>
              Share code <code>{game.inviteCode}</code> or this link.
            </p>
          </div>
          <button
            type="button"
            className="secondary"
            onClick={() => navigator.clipboard.writeText(inviteUrl || game.inviteCode || "")}
          >
            Copy invite link
          </button>
        </section>
      )}

      {opponentDisconnected && <section className="banner warn">Opponent disconnected. Waiting for them to reconnect…</section>}
      {chess.error && (
        <section className="banner warn" onClick={() => chess.clearError()}>
          {chess.error}
        </section>
      )}

      <div className="game-layout">
        <section className="board-column">
          <PlayerBar
            name={topColor === "white" ? game.white.name : (game.black?.name ?? "Waiting")}
            connected={topColor === "white" ? game.white.connected : Boolean(game.black?.connected)}
            captured={capturedTop ?? []}
            captureColor={topColor === "white" ? "b" : "w"}
          />
          <ClockFace
            color={topColor}
            clocks={game.clocks}
            active={game.clocks.running === topColor}
            label={topColor === "white" ? "White" : "Black"}
          />
          <ChessBoard
            game={game}
            flipped={flipped}
            canMove={canMove}
            onMove={(from, to, promotion) =>
              chess.send(promotion ? { type: "move", from, to, promotion } : { type: "move", from, to })
            }
          />
          <ClockFace
            color={bottomColor}
            clocks={game.clocks}
            active={game.clocks.running === bottomColor}
            label={bottomColor === "white" ? "White" : "Black"}
          />
          <PlayerBar
            name={bottomColor === "white" ? game.white.name : (game.black?.name ?? "Waiting")}
            connected={bottomColor === "white" ? game.white.connected : Boolean(game.black?.connected)}
            captured={capturedBottom ?? []}
            captureColor={bottomColor === "white" ? "b" : "w"}
          />
        </section>

        <aside className="side-column">
          <div className="panel tight">
            <h2>Status</h2>
            {game.status === "playing" && (
              <p>
                {game.turn === game.you ? "Your move" : game.you === "spectator" ? `${game.turn} to move` : "Opponent to move"}
                {game.inCheck ? " · Check" : ""}
              </p>
            )}
            {game.status === "waiting" && <p>Share the invite and wait for a second player.</p>}
            {game.result && (
              <div className="modal-card">
                <p className="result">{resultText(game.result, game.you)}</p>
                <a href={`/replay/${game.gameId}`}>Review with engine</a>
              </div>
            )}
            {game.drawOffer && game.drawOffer !== game.you && game.you !== "spectator" && (
              <div className="actions">
                <button type="button" className="primary" onClick={() => chess.send({ type: "accept_draw" })}>
                  Accept draw
                </button>
                <button type="button" className="ghost" onClick={() => chess.send({ type: "decline_draw" })}>
                  Decline
                </button>
              </div>
            )}
            {game.drawOffer === game.you && <p className="muted">Draw offer sent.</p>}
          </div>

          {game.you !== "spectator" && game.status === "playing" && (
            <div className="actions wrap">
              <button type="button" className="ghost" onClick={() => chess.send({ type: "offer_draw" })}>
                Offer draw
              </button>
              <button type="button" className="danger" onClick={() => chess.send({ type: "resign" })}>
                Resign
              </button>
            </div>
          )}

          {game.status === "finished" && game.you !== "spectator" && (
            <div className="actions wrap">
              <button type="button" className="primary" onClick={() => chess.send({ type: "rematch" })}>
                {game.rematch[game.you] ? "Rematch requested" : "Rematch"}
              </button>
              <button
                type="button"
                className="secondary"
                onClick={() => {
                  chess.leaveGame();
                  navigate("/play");
                }}
              >
                Back to lobby
              </button>
            </div>
          )}

          <div className="panel tight moves">
            <h2>Moves</h2>
            <ol>
              {chunkMoves(game.history.map((move) => move.san)).map((pair, index) => (
                <li key={index}>
                  <span>{index + 1}.</span>
                  <span>{pair[0]}</span>
                  <span>{pair[1] ?? ""}</span>
                </li>
              ))}
            </ol>
          </div>

          <div className="panel tight chat">
            <h2>{game.you === "spectator" ? "Spectator chat" : "Chat"}</h2>
            <div className="chat-log">
              {chess.chat.map((line) => (
                <p key={`${line.at}-${line.name}-${line.text}`}>
                  <strong>{line.name}</strong> {line.text}
                </p>
              ))}
            </div>
            <form
              onSubmit={(event) => {
                event.preventDefault();
                if (!chatText.trim()) return;
                chess.send({
                  type: "chat",
                  text: chatText,
                  channel: game.you === "spectator" ? "spectator" : "player",
                });
                setChatText("");
              }}
            >
              <input value={chatText} maxLength={200} placeholder="Message" onChange={(event) => setChatText(event.target.value)} />
              <button type="submit" className="secondary">
                Send
              </button>
            </form>
          </div>
        </aside>
      </div>
    </main>
  );
}

function PlayerBar({
  name,
  connected,
  captured,
  captureColor,
}: {
  name: string;
  connected: boolean;
  captured: string[];
  captureColor: "w" | "b";
}) {
  return (
    <div className="player-bar">
      <div>
        <strong>{name}</strong>
        <span className={connected ? "dot on" : "dot"} />
      </div>
      <div className="captured">
        {captured.map((piece, index) => (
          <span key={`${piece}-${index}`} className="captured-piece">
            <Piece color={captureColor} type={piece as PieceSymbol} />
          </span>
        ))}
      </div>
    </div>
  );
}

function chunkMoves(sans: string[]): string[][] {
  const rows: string[][] = [];
  for (let i = 0; i < sans.length; i += 2) {
    rows.push([sans[i] ?? "", sans[i + 1] ?? ""]);
  }
  return rows;
}