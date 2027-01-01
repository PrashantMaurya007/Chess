import { useEffect, useState } from "react";
import { api } from "../lib/api";
import { TIME_CONTROL_IDS, type TimeControlId } from "../../../shared/protocol";

type FriendRow = { status: string; requester: string; addressee: string; requester_id: string; addressee_id: string };

export function Friends() {
  const [rows, setRows] = useState<FriendRow[]>([]);
  const [online, setOnline] = useState<string[]>([]);
  const [username, setUsername] = useState("");
  const [timeControl, setTimeControl] = useState<TimeControlId>("5+0");
  const [message, setMessage] = useState<string | null>(null);
  const [incoming, setIncoming] = useState<{ id: string; fromName: string; timeControl: string }[]>([]);

  async function reload() {
    const body = await api<{ friends: FriendRow[]; online: string[] }>("/api/friends");
    setRows(body.friends);
    setOnline(body.online);
    const inbox = await api<{ incoming: { id: string; fromName: string; timeControl: string }[] }>("/api/challenge/inbox");
    setIncoming(inbox.incoming);
  }

  useEffect(() => {
    void reload().catch((err: unknown) => setMessage(err instanceof Error ? err.message : "Could not load friends"));
    const id = window.setInterval(() => void reload().catch(() => undefined), 4000);
    return () => window.clearInterval(id);
  }, []);

  return (
    <main className="page">
      <h1>Friends</h1>
      <form
        className="join-row"
        onSubmit={(event) => {
          event.preventDefault();
          void api("/api/friends/request", { method: "POST", body: JSON.stringify({ username }) })
            .then(() => reload())
            .catch((err: unknown) => setMessage(err instanceof Error ? err.message : "Failed"));
        }}
      >
        <input value={username} placeholder="Username" onChange={(event) => setUsername(event.target.value)} />
        <button className="secondary" type="submit">
          Add friend
        </button>
      </form>
      {message && <p className="banner warn">{message}</p>}
      <section className="panel">
        <h2>Challenges</h2>
        {incoming.length === 0 && <p className="muted">No incoming challenges.</p>}
        {incoming.map((challenge) => (
          <p key={challenge.id}>
            {challenge.fromName} · {challenge.timeControl}{" "}
            <button
              type="button"
              className="primary small"
              onClick={() =>
                void api<{ gameId: string }>("/api/challenge/accept", {
                  method: "POST",
                  body: JSON.stringify({ id: challenge.id }),
                }).then((body) => {
                  window.location.href = `/game/${body.gameId}`;
                })
              }
            >
              Accept
            </button>
          </p>
        ))}
      </section>
      <ul className="live-list panel">
        {rows.map((row) => {
          const other = row.requester;
          return (
            <li key={`${row.requester}-${row.addressee}`}>
              <div>
                <strong>
                  {row.requester} → {row.addressee}
                </strong>
                <span>
                  {row.status}
                  {online.includes(row.requester) || online.includes(row.addressee) ? " · online" : ""}
                </span>
              </div>
              {row.status === "pending" && (
                <button
                  type="button"
                  className="ghost"
                  onClick={() =>
                    void api("/api/friends/accept", { method: "POST", body: JSON.stringify({ username: row.requester }) }).then(
                      () => reload(),
                    )
                  }
                >
                  Accept
                </button>
              )}
              {row.status === "accepted" && (
                <button
                  type="button"
                  className="secondary"
                  onClick={() =>
                    void api("/api/challenge", {
                      method: "POST",
                      body: JSON.stringify({ username: other === row.requester ? row.addressee : row.requester, timeControl }),
                    }).then(() => setMessage("Challenge sent."))
                  }
                >
                  Challenge
                </button>
              )}
            </li>
          );
        })}
      </ul>
      <label className="field">
        Challenge time control
        <select value={timeControl} onChange={(event) => setTimeControl(event.target.value as TimeControlId)}>
          {TIME_CONTROL_IDS.map((id) => (
            <option key={id}>{id}</option>
          ))}
        </select>
      </label>
    </main>
  );
}
