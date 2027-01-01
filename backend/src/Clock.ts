import type { ClockSnapshot, PlayerColor } from "../../shared/protocol.js";

export class Clock {
  whiteMs: number;
  blackMs: number;
  running: PlayerColor | null = null;
  updatedAt: number;

  constructor(
    initialMs: number,
    readonly incrementMs: number,
    now = Date.now(),
  ) {
    this.whiteMs = initialMs;
    this.blackMs = initialMs;
    this.updatedAt = now;
  }

  start(color: PlayerColor, now = Date.now()): void {
    this.applyElapsed(now);
    this.running = color;
    this.updatedAt = now;
  }

  pause(now = Date.now()): void {
    this.applyElapsed(now);
    this.running = null;
    this.updatedAt = now;
  }

  onMove(moved: PlayerColor, now = Date.now()): void {
    this.applyElapsed(now);
    if (moved === "white") this.whiteMs += this.incrementMs;
    else this.blackMs += this.incrementMs;
    this.running = moved === "white" ? "black" : "white";
    this.updatedAt = now;
  }

  flagFallen(now = Date.now()): PlayerColor | null {
    this.applyElapsed(now);
    if (this.whiteMs <= 0) return "white";
    if (this.blackMs <= 0) return "black";
    return null;
  }

  snapshot(now = Date.now()): ClockSnapshot {
    this.applyElapsed(now);
    return {
      whiteMs: Math.max(0, this.whiteMs),
      blackMs: Math.max(0, this.blackMs),
      running: this.running,
      updatedAt: this.updatedAt,
    };
  }

  private applyElapsed(now: number): void {
    if (!this.running) {
      this.updatedAt = now;
      return;
    }
    const elapsed = Math.max(0, now - this.updatedAt);
    if (this.running === "white") this.whiteMs = Math.max(0, this.whiteMs - elapsed);
    else this.blackMs = Math.max(0, this.blackMs - elapsed);
    this.updatedAt = now;
  }
}
