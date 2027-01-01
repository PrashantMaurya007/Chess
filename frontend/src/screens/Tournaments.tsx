import { useEffect, useState } from "react";
import { api } from "../lib/api";

type Tournament = { id: string; name: string; time_control: string; status: string; ends_at: string };

export function Tournaments() {
  const [items, setItems] = useState<Tournament[]>([]);
  const [standings, setStandings] = useState<{ username: string; score: number; games: number }[]>([]);
  const [active, setActive] = useState<string | null>(null);

  useEffect(() => {
    void api<{ tournaments: Tournament[] }>("/api/tournaments").then((body) => {
      setItems(body.tournaments);
      setActive(body.tournaments[0]?.id ?? null);
    });
  }, []);

  useEffect(() => {
    if (!active) return;
    void api<{ standings: { username: string; score: number; games: number }[] }>(`/api/tournaments/${active}`).then((body) =>
      setStandings(body.standings),
    );
  }, [active]);

  return (
    <main className="page">
      <h1>Arena tournaments</h1>
      <p className="muted">Join the current quick arena, then play rated games. Wins score 1, draws score ½.</p>
      {items.map((item) => (
        <section key={item.id} className="panel">
          <h2>{item.name}</h2>
          <p className="muted">
            {item.time_control} · {item.status} · ends {new Date(item.ends_at).toLocaleTimeString()}
          </p>
          <button
            type="button"
            className="primary"
            onClick={() =>
              void api("/api/tournaments/join", { method: "POST", body: JSON.stringify({ id: item.id }) }).then(() =>
                setActive(item.id),
              )
            }
          >
            Join
          </button>
        </section>
      ))}
      <ol className="panel rank-list">
        {standings.map((row, index) => (
          <li key={row.username}>
            <span>{index + 1}</span>
            <span>{row.username}</span>
            <strong>{row.score}</strong>
            <span className="muted">{row.games} games</span>
          </li>
        ))}
      </ol>
    </main>
  );
}
