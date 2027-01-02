import type { IncomingMessage, ServerResponse } from "node:http";
import {
  clearSessionCookie,
  createSession,
  createUser,
  deleteSession,
  findUserByEmail,
  findUserByGoogleId,
  findUserById,
  findUserByUsername,
  hashPassword,
  normalizeEmail,
  normalizeUsername,
  publicUser,
  readCookie,
  requestIsSecure,
  sameOriginWrite,
  setSessionCookie,
  userFromRequest,
  validPassword,
  verifyPassword,
  type AuthUser,
} from "./auth.js";
import { sql } from "./db.js";
import { createId } from "./ids.js";
import { puzzleForDate, todayKey } from "./puzzles.js";
import { RateLimiter } from "./rateLimit.js";
import { config } from "./config.js";
import type { GameManager } from "./GameManager.js";

const authLimit = new Map<string, RateLimiter>();

function limiterFor(ip: string): RateLimiter {
  let limiter = authLimit.get(ip);
  if (!limiter) {
    limiter = new RateLimiter(12, 15 * 60_000);
    authLimit.set(ip, limiter);
  }
  return limiter;
}

function json(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
  res.end(JSON.stringify(body));
}

async function readBody(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buf.length;
    if (size > 8_192) throw new Error("too_large");
    chunks.push(buf);
  }
  if (chunks.length === 0) return {};
  return JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown;
}

function clientIp(req: IncomingMessage): string {
  const forwarded = req.headers["x-forwarded-for"];
  if (typeof forwarded === "string" && forwarded.trim()) return forwarded.split(",")[0]!.trim();
  return req.socket.remoteAddress ?? "unknown";
}

function googleConfigured(): boolean {
  return Boolean(process.env.GOOGLE_CLIENT_ID?.trim() && process.env.GOOGLE_CLIENT_SECRET?.trim());
}

export async function handleApi(
  req: IncomingMessage,
  res: ServerResponse,
  manager: GameManager,
): Promise<boolean> {
  const url = new URL(req.url ?? "/", "http://localhost");
  if (!url.pathname.startsWith("/api/")) return false;
  const method = req.method ?? "GET";
  const secure = requestIsSecure(req);

  try {
    if (method !== "GET" && method !== "HEAD" && !sameOriginWrite(req) && url.pathname !== "/api/auth/google/callback") {
      json(res, 403, { error: "Cross-site request blocked." });
      return true;
    }

    if (url.pathname === "/api/stats" && method === "GET") {
      const stats = manager.stats();
      const users = await sql<{ n: string }>("select count(*)::text as n from users");
      json(res, 200, { ...stats, players: Number(users[0]?.n ?? 0), google: googleConfigured() });
      return true;
    }

    if (url.pathname === "/api/auth/providers" && method === "GET") {
      json(res, 200, { google: googleConfigured() });
      return true;
    }

    if (url.pathname === "/api/auth/me" && method === "GET") {
      const user = await userFromRequest(req);
      json(res, 200, { user });
      return true;
    }

    if (url.pathname === "/api/auth/signup" && method === "POST") {
      if (!limiterFor(clientIp(req)).allow()) {
        json(res, 429, { error: "Too many attempts. Try again later." });
        return true;
      }
      const body = (await readBody(req)) as Record<string, unknown>;
      const email = normalizeEmail(body.email);
      const username = normalizeUsername(body.username);
      if (!email || !username || !validPassword(body.password)) {
        json(res, 400, { error: "Use a valid email, a 3–20 character username, and a password of 8+ characters." });
        return true;
      }
      if ((await findUserByEmail(email)) || (await findUserByUsername(username))) {
        json(res, 409, { error: "That email or username is already taken." });
        return true;
      }
      const user = await createUser({ email, username, passwordHash: await hashPassword(body.password) });
      const token = await createSession(user.id);
      setSessionCookie(res, token, secure);
      json(res, 200, { user });
      return true;
    }

    if (url.pathname === "/api/auth/login" && method === "POST") {
      if (!limiterFor(clientIp(req)).allow()) {
        json(res, 429, { error: "Too many attempts. Try again later." });
        return true;
      }
      const body = (await readBody(req)) as Record<string, unknown>;
      const email = normalizeEmail(body.email);
      if (!email || !validPassword(body.password)) {
        json(res, 400, { error: "Invalid email or password." });
        return true;
      }
      const row = await findUserByEmail(email);
      if (!row || !(await verifyPassword(body.password, row.password_hash))) {
        json(res, 401, { error: "Invalid email or password." });
        return true;
      }
      const token = await createSession(row.id);
      setSessionCookie(res, token, secure);
      json(res, 200, { user: publicUser(row) });
      return true;
    }

    if (url.pathname === "/api/auth/logout" && method === "POST") {
      await deleteSession(readCookie(req));
      clearSessionCookie(res, secure);
      json(res, 200, { ok: true });
      return true;
    }

    if (url.pathname === "/api/auth/google" && method === "GET") {
      if (!googleConfigured()) {
        json(res, 404, { error: "Google sign-in is not configured." });
        return true;
      }
      const redirect = `${publicOrigin(req)}/api/auth/google/callback`;
      const target = new URL("https://accounts.google.com/o/oauth2/v2/auth");
      target.searchParams.set("client_id", process.env.GOOGLE_CLIENT_ID!.trim());
      target.searchParams.set("redirect_uri", redirect);
      target.searchParams.set("response_type", "code");
      target.searchParams.set("scope", "openid email profile");
      target.searchParams.set("prompt", "select_account");
      res.writeHead(302, { location: target.toString() });
      res.end();
      return true;
    }

    if (url.pathname === "/api/auth/google/callback" && method === "GET") {
      if (!googleConfigured()) {
        json(res, 404, { error: "Google sign-in is not configured." });
        return true;
      }
      const code = url.searchParams.get("code");
      if (!code) {
        json(res, 400, { error: "Missing Google code." });
        return true;
      }
      const redirect = `${publicOrigin(req)}/api/auth/google/callback`;
      const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          code,
          client_id: process.env.GOOGLE_CLIENT_ID!.trim(),
          client_secret: process.env.GOOGLE_CLIENT_SECRET!.trim(),
          redirect_uri: redirect,
          grant_type: "authorization_code",
        }),
      });
      const tokenJson = (await tokenRes.json()) as { access_token?: string };
      if (!tokenJson.access_token) {
        json(res, 401, { error: "Google sign-in failed." });
        return true;
      }
      const profileRes = await fetch("https://www.googleapis.com/oauth2/v2/userinfo", {
        headers: { authorization: `Bearer ${tokenJson.access_token}` },
      });
      const profile = (await profileRes.json()) as { id?: string; email?: string; name?: string };
      const email = normalizeEmail(profile.email);
      if (!profile.id || !email) {
        json(res, 401, { error: "Google did not return an email." });
        return true;
      }
      let row = (await findUserByGoogleId(profile.id)) ?? (await findUserByEmail(email));
      if (!row) {
        const base = (profile.name ?? email.split("@")[0] ?? "player").replace(/[^A-Za-z0-9_]/g, "").slice(0, 16) || "player";
        let username = base;
        let n = 0;
        while (await findUserByUsername(username)) {
          n += 1;
          username = `${base}${n}`.slice(0, 20);
        }
        const user = await createUser({
          email,
          username,
          passwordHash: await hashPassword(createId("oauth")),
          googleId: profile.id,
        });
        row = await findUserById(user.id);
      } else if (!row.google_id) {
        await sql("update users set google_id = $1 where id = $2", [profile.id, row.id]);
      }
      if (!row) {
        json(res, 500, { error: "Could not create account." });
        return true;
      }
      const session = await createSession(row.id);
      setSessionCookie(res, session, secure);
      res.writeHead(302, { location: "/play" });
      res.end();
      return true;
    }

    if (url.pathname.startsWith("/api/users/") && method === "GET") {
      const username = decodeURIComponent(url.pathname.slice("/api/users/".length));
      const row = await findUserByUsername(username);
      if (!row) {
        json(res, 404, { error: "Player not found." });
        return true;
      }
      const history = await sql(
        `select rating, created_at from rating_history where user_id = $1 order by created_at asc limit 100`,
        [row.id],
      );
      const games = await sql(
        `select id, white_name, black_name, result_winner, result_reason, time_control, rated, ended_at,
                white_rating_after, black_rating_after
         from games where white_user_id = $1 or black_user_id = $1
         order by ended_at desc limit 30`,
        [row.id],
      );
      json(res, 200, {
        user: {
          username: row.username,
          rating: row.rating,
          wins: row.wins,
          losses: row.losses,
          draws: row.draws,
        },
        history,
        games,
      });
      return true;
    }

    if (url.pathname === "/api/leaderboard" && method === "GET") {
      const period = url.searchParams.get("period") ?? "all";
      if (period === "all") {
        const rows = await sql(
          `select username, rating, wins, losses, draws from users order by rating desc, wins desc limit 25`,
        );
        json(res, 200, { period, players: rows });
        return true;
      }
      const interval = period === "daily" ? "1 day" : "7 days";
      const rows = await sql(
        `select u.username, u.rating,
                count(*)::int as games,
                sum(case when (g.white_user_id = u.id and g.result_winner = 'white')
                           or (g.black_user_id = u.id and g.result_winner = 'black') then 1 else 0 end)::int as wins
         from users u
         join games g on g.white_user_id = u.id or g.black_user_id = u.id
         where g.rated = true and g.ended_at > now() - $1::interval
         group by u.id
         order by wins desc, u.rating desc
         limit 25`,
        [interval],
      );
      json(res, 200, { period, players: rows });
      return true;
    }

    if (url.pathname.startsWith("/api/games/") && method === "GET") {
      const id = decodeURIComponent(url.pathname.slice("/api/games/".length).replace(/\/pgn$/, ""));
      const rows = await sql<{ id: string; pgn: string; white_name: string; black_name: string; result_reason: string; result_winner: string | null }>(
        "select id, pgn, white_name, black_name, result_reason, result_winner from games where id = $1",
        [id],
      );
      if (!rows[0]) {
        json(res, 404, { error: "Game not found." });
        return true;
      }
      if (url.pathname.endsWith("/pgn")) {
        res.writeHead(200, {
          "content-type": "application/x-chess-pgn; charset=utf-8",
          "content-disposition": `attachment; filename="${id}.pgn"`,
        });
        res.end(rows[0].pgn);
        return true;
      }
      json(res, 200, { game: rows[0] });
      return true;
    }

    if (url.pathname === "/api/puzzles/today" && method === "GET") {
      const puzzle = puzzleForDate();
      const user = await userFromRequest(req);
      let streak = 0;
      let solved = false;
      if (user) {
        const solves = await sql<{ puzzle_date: string }>(
          "select puzzle_date from puzzle_solves where user_id = $1 order by puzzle_date desc limit 60",
          [user.id],
        );
        solved = solves.some((row) => row.puzzle_date === todayKey());
        streak = countStreak(solves.map((row) => row.puzzle_date));
      }
      json(res, 200, { puzzle, date: todayKey(), streak, solved, license: "Puzzle positions are original training positions bundled with this app." });
      return true;
    }

    const user = await userFromRequest(req);

    if (url.pathname === "/api/puzzles/today/complete" && method === "POST") {
      if (!user) {
        json(res, 401, { error: "Log in to save a puzzle streak." });
        return true;
      }
      await sql(
        "insert into puzzle_solves (user_id, puzzle_date) values ($1, $2) on conflict do nothing",
        [user.id, todayKey()],
      );
      json(res, 200, { ok: true });
      return true;
    }

    if (url.pathname === "/api/friends" && method === "GET") {
      if (!user) {
        json(res, 401, { error: "Log in to see friends." });
        return true;
      }
      const rows = await sql(
        `select f.status, f.requester_id, f.addressee_id,
                ru.username as requester, au.username as addressee
         from friendships f
         join users ru on ru.id = f.requester_id
         join users au on au.id = f.addressee_id
         where f.requester_id = $1 or f.addressee_id = $1`,
        [user.id],
      );
      json(res, 200, { friends: rows, online: manager.onlineUsernames() });
      return true;
    }

    if (url.pathname === "/api/friends/request" && method === "POST") {
      if (!user) {
        json(res, 401, { error: "Log in first." });
        return true;
      }
      const body = (await readBody(req)) as { username?: string };
      const target = body.username ? await findUserByUsername(body.username) : null;
      if (!target || target.id === user.id) {
        json(res, 404, { error: "Player not found." });
        return true;
      }
      await sql(
        `insert into friendships (requester_id, addressee_id, status) values ($1, $2, 'pending')
         on conflict do nothing`,
        [user.id, target.id],
      );
      json(res, 200, { ok: true });
      return true;
    }

    if (url.pathname === "/api/friends/accept" && method === "POST") {
      if (!user) {
        json(res, 401, { error: "Log in first." });
        return true;
      }
      const body = (await readBody(req)) as { username?: string };
      const target = body.username ? await findUserByUsername(body.username) : null;
      if (!target) {
        json(res, 404, { error: "Player not found." });
        return true;
      }
      await sql(
        `update friendships set status = 'accepted'
         where requester_id = $1 and addressee_id = $2 and status = 'pending'`,
        [target.id, user.id],
      );
      json(res, 200, { ok: true });
      return true;
    }

    if (url.pathname === "/api/challenge" && method === "POST") {
      if (!user) {
        json(res, 401, { error: "Log in to challenge a friend." });
        return true;
      }
      const body = (await readBody(req)) as { username?: string; timeControl?: string };
      const target = body.username ? await findUserByUsername(body.username) : null;
      if (!target) {
        json(res, 404, { error: "Player not found." });
        return true;
      }
      const challenge = manager.createChallenge(user, target.id, target.username, body.timeControl ?? "5+0");
      json(res, 200, { challenge });
      return true;
    }

    if (url.pathname === "/api/challenge/inbox" && method === "GET") {
      if (!user) {
        json(res, 200, { incoming: [] });
        return true;
      }
      json(res, 200, { incoming: manager.challengesFor(user.id) });
      return true;
    }

    if (url.pathname === "/api/challenge/accept" && method === "POST") {
      if (!user) {
        json(res, 401, { error: "Log in first." });
        return true;
      }
      const body = (await readBody(req)) as { id?: string };
      const gameId = body.id ? manager.acceptChallenge(body.id, user) : null;
      if (!gameId) {
        json(res, 404, { error: "Challenge not found." });
        return true;
      }
      json(res, 200, { gameId });
      return true;
    }

    if (url.pathname === "/api/report" && method === "POST") {
      if (!user) {
        json(res, 401, { error: "Log in to report a player." });
        return true;
      }
      const body = (await readBody(req)) as { username?: string; reason?: string };
      const target = body.username ? await findUserByUsername(body.username) : null;
      const reason = typeof body.reason === "string" ? body.reason.trim().slice(0, 200) : "";
      if (!target || reason.length < 3) {
        json(res, 400, { error: "Choose a player and a short reason." });
        return true;
      }
      await sql("insert into reports (id, reporter_id, target_id, reason) values ($1, $2, $3, $4)", [
        createId("rep"),
        user.id,
        target.id,
        reason,
      ]);
      json(res, 200, { ok: true });
      return true;
    }

    if ((url.pathname === "/api/block" || url.pathname === "/api/mute") && method === "POST") {
      if (!user) {
        json(res, 401, { error: "Log in first." });
        return true;
      }
      const body = (await readBody(req)) as { username?: string };
      const target = body.username ? await findUserByUsername(body.username) : null;
      if (!target) {
        json(res, 404, { error: "Player not found." });
        return true;
      }
      const table = url.pathname === "/api/block" ? "blocks" : "mutes";
      const a = url.pathname === "/api/block" ? "blocker_id" : "muter_id";
      const b = url.pathname === "/api/block" ? "blocked_id" : "muted_id";
      await sql(`insert into ${table} (${a}, ${b}) values ($1, $2) on conflict do nothing`, [user.id, target.id]);
      json(res, 200, { ok: true });
      return true;
    }

    if (url.pathname === "/api/tournaments" && method === "GET") {
      await manager.ensureTournament();
      const rows = await sql("select * from tournaments order by starts_at desc limit 8");
      json(res, 200, { tournaments: rows });
      return true;
    }

    if (url.pathname === "/api/tournaments/join" && method === "POST") {
      if (!user) {
        json(res, 401, { error: "Log in to join a tournament." });
        return true;
      }
      const body = (await readBody(req)) as { id?: string };
      if (!body.id) {
        json(res, 400, { error: "Missing tournament." });
        return true;
      }
      await sql(
        `insert into tournament_players (tournament_id, user_id) values ($1, $2) on conflict do nothing`,
        [body.id, user.id],
      );
      json(res, 200, { ok: true });
      return true;
    }

    if (url.pathname.startsWith("/api/tournaments/") && method === "GET") {
      const id = decodeURIComponent(url.pathname.slice("/api/tournaments/".length));
      const standings = await sql(
        `select u.username, tp.score, tp.games, u.rating
         from tournament_players tp join users u on u.id = tp.user_id
         where tp.tournament_id = $1
         order by tp.score desc, u.rating desc`,
        [id],
      );
      json(res, 200, { standings });
      return true;
    }

    if (url.pathname === "/api/admin/queue" && method === "GET") {
      if (!user?.isAdmin) {
        json(res, 403, { error: "Admin only." });
        return true;
      }
      const flags = await sql(
        `select f.id, f.reason, f.score, f.status, f.created_at, u.username
         from anticheat_flags f join users u on u.id = f.user_id
         where f.status = 'open' order by f.created_at desc limit 50`,
      );
      const reports = await sql(
        `select r.id, r.reason, r.status, r.created_at, u.username as target, rep.username as reporter
         from reports r
         join users u on u.id = r.target_id
         join users rep on rep.id = r.reporter_id
         where r.status = 'open' order by r.created_at desc limit 50`,
      );
      json(res, 200, { flags, reports });
      return true;
    }

    if (url.pathname === "/api/admin/resolve" && method === "POST") {
      if (!user?.isAdmin) {
        json(res, 403, { error: "Admin only." });
        return true;
      }
      const body = (await readBody(req)) as { kind?: string; id?: string };
      if (body.kind === "flag" && body.id) await sql("update anticheat_flags set status = 'closed' where id = $1", [body.id]);
      if (body.kind === "report" && body.id) await sql("update reports set status = 'closed' where id = $1", [body.id]);
      json(res, 200, { ok: true });
      return true;
    }

    json(res, 404, { error: "Not found." });
    return true;
  } catch (error) {
    const message = error instanceof Error ? error.message : "error";
    json(res, message === "too_large" ? 413 : 400, { error: "Request failed." });
    return true;
  }
}

function publicOrigin(req: IncomingMessage): string {
  if (config.publicOrigin) return config.publicOrigin.replace(/\/$/, "");
  const host = req.headers.host ?? "localhost";
  const proto = requestIsSecure(req) ? "https" : "http";
  return `${proto}://${Array.isArray(host) ? host[0] : host}`;
}

function countStreak(dates: string[]): number {
  if (dates.length === 0) return 0;
  const set = new Set(dates);
  let streak = 0;
  const cursor = new Date();
  for (;;) {
    const key = cursor.toISOString().slice(0, 10);
    if (!set.has(key)) break;
    streak += 1;
    cursor.setUTCDate(cursor.getUTCDate() - 1);
  }
  return streak;
}

export type { AuthUser };
