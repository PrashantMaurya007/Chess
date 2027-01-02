import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../lib/api";

export function Home() {
  const [stats, setStats] = useState({ games: 0, queued: 0, players: 0 });

  useEffect(() => {
    void api<{ games: number; queued: number; players: number }>("/api/stats")
      .then(setStats)
      .catch(() => undefined);
  }, []);

  return (
    <main className="page home">
      <section className="hero-grid">
        <div>
          <p className="eyebrow">Play anyone, anywhere</p>
          <h1>A chess club that fits in a browser tab.</h1>
          <p className="lede">
            Rated games, private invites, live spectating, puzzles, and a Stockfish opponent. Guests can jump in. Accounts
            keep your rating and history.
          </p>
          <div className="cta-row">
            <Link className="primary" to="/play">
              Play Now
            </Link>
            <Link className="secondary" to="/play?friend=1">
              Play a Friend
            </Link>
            <Link className="ghost" to="/play#live">
              Watch Live
            </Link>
          </div>
          <dl className="stat-row">
            <div>
              <dt>Games open</dt>
              <dd>{stats.games}</dd>
            </div>
            <div>
              <dt>In queue</dt>
              <dd>{stats.queued}</dd>
            </div>
            <div>
              <dt>Registered players</dt>
              <dd>{stats.players}</dd>
            </div>
          </dl>
        </div>
        <div className="hero-board" aria-hidden="true">
          {Array.from({ length: 64 }, (_, i) => (
            <span key={i} className={(Math.floor(i / 8) + i) % 2 === 0 ? "hb light" : "hb dark"} />
          ))}
          <span className="hero-piece">♞</span>
        </div>
      </section>

      <section className="feature-grid">
        {[
          ["Rated play", "Log in and every finished game updates a simple Elo rating."],
          ["Watch any board", "Each match has a shareable watch link with clocks and the move list."],
          ["Train", "Daily puzzles, computer games, and post-game engine review."],
          ["Stay social", "Friends, challenges, tournaments, and a profile with rating history."],
        ].map(([title, text]) => (
          <article key={title} className="panel">
            <h2>{title}</h2>
            <p className="muted">{text}</p>
          </article>
        ))}
      </section>

      <section className="panel">
        <h2>How it works</h2>
        <ol className="steps">
          <li>Choose Play Now for a random opponent, or Play a Friend for an invite link.</li>
          <li>The server checks every move and runs the clocks.</li>
          <li>Share the watch link, review the game, and climb the leaderboard.</li>
        </ol>
      </section>
    </main>
  );
}
