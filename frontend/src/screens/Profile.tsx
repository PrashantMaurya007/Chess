import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api } from "../lib/api";

type ProfileData = {
  user: { username: string; rating: number; wins: number; losses: number; draws: number };
  history: { rating: number; created_at: string }[];
  games: {
    id: string;
    white_name: string;
    black_name: string;
    result_winner: string | null;
    result_reason: string;
    time_control: string;
    rated: boolean;
  }[];
};

export function Profile() {
  const { username = "" } = useParams();
  const [data, setData] = useState<ProfileData | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void api<ProfileData>(`/api/users/${encodeURIComponent(username)}`)
      .then(setData)
      .catch((err: unknown) => setError(err instanceof Error ? err.message : "Not found"));
  }, [username]);

  if (error) return <main className="page"><p>{error}</p></main>;
  if (!data) return <main className="page"><p className="muted">Loading profile…</p></main>;

  const ratings = data.history.map((row) => row.rating);
  const min = Math.min(...ratings, data.user.rating);
  const max = Math.max(...ratings, data.user.rating);
  const points = ratings
    .map((rating, index) => {
      const x = ratings.length === 1 ? 0 : (index / (ratings.length - 1)) * 100;
      const y = max === min ? 50 : 100 - ((rating - min) / (max - min)) * 100;
      return `${x},${y}`;
    })
    .join(" ");

  return (
    <main className="page">
      <h1>{data.user.username}</h1>
      <p className="lede">
        Rating {data.user.rating} · {data.user.wins}W {data.user.losses}L {data.user.draws}D
      </p>
      <section className="panel">
        <h2>Rating history</h2>
        {ratings.length < 2 ? (
          <p className="muted">Play a rated game to start the chart.</p>
        ) : (
          <svg viewBox="0 0 100 100" className="chart" role="img" aria-label="Rating history">
            <polyline fill="none" stroke="currentColor" strokeWidth="2" points={points} />
          </svg>
        )}
      </section>
      <section className="panel">
        <h2>Recent games</h2>
        <ul className="live-list">
          {data.games.map((game) => (
            <li key={game.id}>
              <div>
                <strong>
                  {game.white_name} vs {game.black_name}
                </strong>
                <span>
                  {game.time_control} · {game.result_winner ?? "draw"} · {game.result_reason}
                  {game.rated ? " · rated" : ""}
                </span>
              </div>
              <Link to={`/replay/${game.id}`}>Replay</Link>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
