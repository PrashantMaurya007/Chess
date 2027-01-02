function intEnv(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const value = Number.parseInt(raw, 10);
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

export const config = {
  port: intEnv("PORT", 3000),
  host: process.env.HOST?.trim() || "0.0.0.0",
  nodeEnv: process.env.NODE_ENV?.trim() || "development",
  graceMs: intEnv("CHESS_GRACE_MS", 60_000),
  heartbeatMs: intEnv("CHESS_HEARTBEAT_MS", 15_000),
  clockTickMs: intEnv("CHESS_CLOCK_TICK_MS", 200),
  finishedGameTtlMs: intEnv("CHESS_FINISHED_TTL_MS", 15 * 60_000),
  waitingGameTtlMs: intEnv("CHESS_WAITING_TTL_MS", 20 * 60_000),
  maxMessageBytes: intEnv("CHESS_MAX_MESSAGE_BYTES", 4_096),
  maxMessagesPerSecond: intEnv("CHESS_MAX_MSG_PER_SEC", 25),
  maxChatPerTenSec: intEnv("CHESS_MAX_CHAT_PER_10S", 6),
  staticDir: process.env.STATIC_DIR?.trim() || "",
  publicOrigin: process.env.PUBLIC_ORIGIN?.trim() || "",
};
