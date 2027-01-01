import { useEffect, useState } from "react";
import type { ClockSnapshot, PlayerColor } from "../../../shared/protocol";
import { formatClock } from "../lib/format";

export function ClockFace({
  color,
  clocks,
  active,
  label,
}: {
  color: PlayerColor;
  clocks: ClockSnapshot;
  active: boolean;
  label: string;
}) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!clocks.running) return;
    const id = window.setInterval(() => setNow(Date.now()), 100);
    return () => window.clearInterval(id);
  }, [clocks.running, clocks.updatedAt]);

  let remaining = color === "white" ? clocks.whiteMs : clocks.blackMs;
  if (clocks.running === color) {
    remaining = Math.max(0, remaining - (now - clocks.updatedAt));
  }

  return (
    <div className={`clock ${active ? "active" : ""} ${remaining < 15_000 ? "low" : ""}`}>
      <span className="clock-label">{label}</span>
      <strong>{formatClock(remaining)}</strong>
    </div>
  );
}
