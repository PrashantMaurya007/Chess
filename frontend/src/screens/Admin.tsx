import { useEffect, useState } from "react";
import { api } from "../lib/api";

export function Admin() {
  const [flags, setFlags] = useState<{ id: string; username: string; reason: string }[]>([]);
  const [reports, setReports] = useState<{ id: string; target: string; reporter: string; reason: string }[]>([]);
  const [error, setError] = useState<string | null>(null);

  async function reload() {
    const body = await api<{ flags: typeof flags; reports: typeof reports }>("/api/admin/queue");
    setFlags(body.flags);
    setReports(body.reports);
  }

  useEffect(() => {
    void reload().catch((err: unknown) => setError(err instanceof Error ? err.message : "Admin only"));
  }, []);

  if (error) return <main className="page"><p>{error}</p></main>;

  return (
    <main className="page">
      <h1>Moderation</h1>
      <section className="panel">
        <h2>Anti-cheat flags</h2>
        {flags.map((flag) => (
          <p key={flag.id}>
            {flag.username}: {flag.reason}{" "}
            <button type="button" className="ghost" onClick={() => void api("/api/admin/resolve", { method: "POST", body: JSON.stringify({ kind: "flag", id: flag.id }) }).then(() => reload())}>
              Close
            </button>
          </p>
        ))}
      </section>
      <section className="panel">
        <h2>Reports</h2>
        {reports.map((report) => (
          <p key={report.id}>
            {report.reporter} reported {report.target}: {report.reason}{" "}
            <button type="button" className="ghost" onClick={() => void api("/api/admin/resolve", { method: "POST", body: JSON.stringify({ kind: "report", id: report.id }) }).then(() => reload())}>
              Close
            </button>
          </p>
        ))}
      </section>
    </main>
  );
}
