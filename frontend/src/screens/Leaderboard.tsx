import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../lib/api";

type Row = { username: string; rating: number; wins?: number; games?: number };

export function Leaderboard() {
  const [period, setPeriod] = useState<"daily" | "weekly" | "all">("all");
  const [players, setPlayers] = useState<Row[]>([]);

  useEffect(() => {
    void api<{ players: Row[] }>(`/api/leaderboard?period=${period}`).then((body) => setPlayers(body.players));
  }, [period]);

  return (
    <main className="page">
      <h1>Leaderboard</h1>
      <div className="tc-row">
        {(["daily", "weekly", "all"] as const).map((id) => (
          <button key={id} type="button" className={period === id ? "chip active" : "chip"} onClick={() => setPeriod(id)}>
            {id === "all" ? "All-time" : id}
          </button>
        ))}
      </div>
      <ol className="panel rank-list">
        {players.map((player, index) => (
          <li key={player.username}>
            <span>{index + 1}</span>
            <Link to={`/u/${player.username}`}>{player.username}</Link>
            <strong>{player.rating}</strong>
            <span className="muted">{player.wins ?? player.games ?? 0} wins</span>
          </li>
        ))}
      </ol>
    </main>
  );
}
