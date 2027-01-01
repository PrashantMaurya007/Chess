import { createHash, randomBytes, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import type { IncomingMessage, ServerResponse } from "node:http";
import { sql } from "./db.js";
import { createId } from "./ids.js";

const scrypt = promisify(scryptCb);
const COOKIE = "chess_sid";
const SESSION_DAYS = 30;

export type AuthUser = {
  id: string;
  email: string;
  username: string;
  rating: number;
  wins: number;
  losses: number;
  draws: number;
  isAdmin: boolean;
  flagged: boolean;
};

type UserRow = {
  id: string;
  email: string;
  username: string;
  password_hash: string;
  rating: number;
  wins: number;
  losses: number;
  draws: number;
  is_admin: boolean;
  flagged: boolean;
  google_id: string | null;
};

export function normalizeEmail(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const email = raw.trim().toLowerCase();
  if (email.length < 5 || email.length > 120) return null;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
  return email;
}

export function normalizeUsername(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const username = raw.trim();
  if (!/^[A-Za-z0-9_]{3,20}$/.test(username)) return null;
  return username;
}

export function validPassword(raw: unknown): raw is string {
  return typeof raw === "string" && raw.length >= 8 && raw.length <= 72;
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16).toString("hex");
  const derived = (await scrypt(password, salt, 64)) as Buffer;
  return `scrypt$${salt}$${derived.toString("hex")}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [scheme, salt, hash] = stored.split("$");
  if (scheme !== "scrypt" || !salt || !hash) return false;
  const derived = (await scrypt(password, salt, 64)) as Buffer;
  const expected = Buffer.from(hash, "hex");
  if (expected.length !== derived.length) return false;
  return timingSafeEqual(expected, derived);
}

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function publicUser(row: UserRow): AuthUser {
  return {
    id: row.id,
    email: row.email,
    username: row.username,
    rating: row.rating,
    wins: row.wins,
    losses: row.losses,
    draws: row.draws,
    isAdmin: row.is_admin,
    flagged: row.flagged,
  };
}

export async function findUserByEmail(email: string): Promise<UserRow | null> {
  const rows = await sql<UserRow>("select * from users where email = $1", [email]);
  return rows[0] ?? null;
}

export async function findUserByUsername(username: string): Promise<UserRow | null> {
  const rows = await sql<UserRow>("select * from users where lower(username) = lower($1)", [username]);
  return rows[0] ?? null;
}

export async function findUserById(id: string): Promise<UserRow | null> {
  const rows = await sql<UserRow>("select * from users where id = $1", [id]);
  return rows[0] ?? null;
}

export async function findUserByGoogleId(googleId: string): Promise<UserRow | null> {
  const rows = await sql<UserRow>("select * from users where google_id = $1", [googleId]);
  return rows[0] ?? null;
}

export async function createUser(opts: {
  email: string;
  username: string;
  passwordHash: string;
  googleId?: string;
}): Promise<AuthUser> {
  const id = createId("u");
  const count = await sql<{ n: string }>("select count(*)::text as n from users");
  const isAdmin = (count[0]?.n ?? "0") === "0";
  await sql(
    `insert into users (id, email, username, password_hash, google_id, is_admin)
     values ($1, $2, $3, $4, $5, $6)`,
    [id, opts.email, opts.username, opts.passwordHash, opts.googleId ?? null, isAdmin],
  );
  await sql("insert into rating_history (id, user_id, rating) values ($1, $2, $3)", [createId("rh"), id, 1200]);
  const row = await findUserById(id);
  if (!row) throw new Error("user insert failed");
  return publicUser(row);
}

export async function createSession(userId: string): Promise<string> {
  const token = randomBytes(32).toString("hex");
  const expires = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000).toISOString();
  await sql("insert into sessions (token_hash, user_id, expires_at) values ($1, $2, $3)", [
    hashToken(token),
    userId,
    expires,
  ]);
  return token;
}

export async function userFromToken(token: string | null): Promise<AuthUser | null> {
  if (!token) return null;
  const rows = await sql<UserRow>(
    `select u.* from sessions s join users u on u.id = s.user_id
     where s.token_hash = $1 and s.expires_at > now()`,
    [hashToken(token)],
  );
  return rows[0] ? publicUser(rows[0]) : null;
}

export async function deleteSession(token: string | null): Promise<void> {
  if (!token) return;
  await sql("delete from sessions where token_hash = $1", [hashToken(token)]);
}

export function readCookie(req: IncomingMessage, name = COOKIE): string | null {
  const header = req.headers.cookie;
  if (!header) return null;
  for (const part of header.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return decodeURIComponent(rest.join("="));
  }
  return null;
}

export function setSessionCookie(res: ServerResponse, token: string, secure: boolean): void {
  const parts = [
    `${COOKIE}=${encodeURIComponent(token)}`,
    "HttpOnly",
    "Path=/",
    "SameSite=Lax",
    `Max-Age=${SESSION_DAYS * 24 * 60 * 60}`,
  ];
  if (secure) parts.push("Secure");
  res.setHeader("Set-Cookie", parts.join("; "));
}

export function clearSessionCookie(res: ServerResponse, secure: boolean): void {
  const parts = [`${COOKIE}=`, "HttpOnly", "Path=/", "SameSite=Lax", "Max-Age=0"];
  if (secure) parts.push("Secure");
  res.setHeader("Set-Cookie", parts.join("; "));
}

export async function userFromRequest(req: IncomingMessage): Promise<AuthUser | null> {
  return userFromToken(readCookie(req));
}

export function requestIsSecure(req: IncomingMessage): boolean {
  const proto = req.headers["x-forwarded-proto"];
  if (typeof proto === "string" && proto.split(",")[0]?.trim() === "https") return true;
  return process.env.NODE_ENV === "production";
}

export function sameOriginWrite(req: IncomingMessage): boolean {
  const site = req.headers["sec-fetch-site"];
  if (site === "same-origin" || site === "none") return true;
  if (typeof site === "string") return false;
  const origin = req.headers.origin;
  return typeof origin === "string" && origin.length > 0;
}
