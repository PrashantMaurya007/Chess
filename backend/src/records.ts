import { sql } from "./db.js";
import { nextRating, scoresFor, START_RATING } from "./elo.js";
import { createId } from "./ids.js";
import type { Game } from "./Game.js";
import { findUserById } from "./auth.js";

export async function persistFinishedGame(
  game: Game,
  whiteUserId: string | null,
  blackUserId: string | null,
): Promise<void> {
  if (!game.result || !game.black) return;
  const existing = await sql("select id from games where id = $1", [game.id]);
  if (existing.length > 0) return;

  const rated = Boolean(whiteUserId && blackUserId && game.result.reason !== "aborted");
  let whiteBefore: number | null = null;
  let blackBefore: number | null = null;
  let whiteAfter: number | null = null;
  let blackAfter: number | null = null;

  if (rated && whiteUserId && blackUserId) {
    const white = await findUserById(whiteUserId);
    const black = await findUserById(blackUserId);
    if (white && black) {
      whiteBefore = white.rating;
      blackBefore = black.rating;
      const scores = scoresFor(game.result.winner);
      whiteAfter = nextRating(white.rating, black.rating, scores.white);
      blackAfter = nextRating(black.rating, white.rating, scores.black);
      await applyResult(whiteUserId, whiteAfter, scores.white, game.id);
      await applyResult(blackUserId, blackAfter, scores.black, game.id);
      await maybeFlag(whiteUserId, game);
      await maybeFlag(blackUserId, game);
    }
  }

  await sql(
    `insert into games (
      id, white_user_id, black_user_id, white_name, black_name, time_control,
      result_winner, result_reason, rated, pgn,
      white_rating_before, black_rating_before, white_rating_after, black_rating_after
    ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
    [
      game.id,
      whiteUserId,
      blackUserId,
      game.white.name,
      game.black.name,
      game.timeControl,
      game.result.winner,
      game.result.reason,
      rated,
      game.pgn(),
      whiteBefore,
      blackBefore,
      whiteAfter,
      blackAfter,
    ],
  );
}

async function applyResult(userId: string, rating: number, score: 0 | 0.5 | 1, gameId: string): Promise<void> {
  const field = score === 1 ? "wins" : score === 0 ? "losses" : "draws";
  await sql(`update users set rating = $1, ${field} = ${field} + 1 where id = $2`, [rating, userId]);
  await sql("insert into rating_history (id, user_id, game_id, rating) values ($1, $2, $3, $4)", [
    createId("rh"),
    userId,
    gameId,
    rating,
  ]);
}

async function maybeFlag(userId: string, game: Game): Promise<void> {
  const recent = await sql<{ n: string; wins: string }>(
    `select count(*)::text as n,
            sum(case when (white_user_id = $1 and result_winner = 'white')
                       or (black_user_id = $1 and result_winner = 'black') then 1 else 0 end)::text as wins
     from games
     where rated = true and (white_user_id = $1 or black_user_id = $1)
       and ended_at > now() - interval '7 days'`,
    [userId],
  );
  const games = Number(recent[0]?.n ?? 0);
  const wins = Number(recent[0]?.wins ?? 0);
  const moves = game.history.length;
  const duration = game.startedAt && game.endedAt ? game.endedAt - game.startedAt : 0;
  const avgMoveMs = moves > 0 ? duration / moves : 0;
  if (games >= 6 && wins / Math.max(games, 1) >= 0.85 && avgMoveMs > 0 && avgMoveMs < 1800) {
    await sql(
      "insert into anticheat_flags (id, user_id, game_id, reason, score) values ($1, $2, $3, $4, $5)",
      [
        createId("flag"),
        userId,
        game.id,
        "High win rate with unusually fast, consistent games",
        wins / games,
      ],
    );
    await sql("update users set flagged = true where id = $1", [userId]);
  }
}

export { START_RATING };
