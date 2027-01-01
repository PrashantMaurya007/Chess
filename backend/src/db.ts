import { readdir, readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import pg from "pg";

const databaseUrl = process.env.DATABASE_URL?.trim() ?? "";
const published = (process.env.CURSOR_APP_ID?.trim() ?? "") !== "";
const here = dirname(fileURLToPath(import.meta.url));

const cache = globalThis as unknown as { dbPool?: pg.Pool; dbLocal?: Promise<PGlite> };

function migrationsDir(): string {
  const candidates = [
    resolve(process.cwd(), "migrations"),
    resolve(process.cwd(), "../migrations"),
    resolve(here, "../../../migrations"),
    resolve(here, "../../../../migrations"),
  ];
  return candidates[0] ?? resolve(process.cwd(), "migrations");
}

export async function sql<T = Record<string, unknown>>(text: string, params: unknown[] = []): Promise<T[]> {
  if (databaseUrl !== "") {
    cache.dbPool ??= new pg.Pool({ connectionString: databaseUrl, max: 5 });
    return (await cache.dbPool.query(text, params)).rows as T[];
  }
  const building =
    process.env.npm_lifecycle_event === "build" || process.env.NEXT_PHASE === "phase-production-build";
  if (published && !building) {
    throw new Error("DATABASE_URL is not set: declare the database in cursor-app.json and publish again");
  }
  cache.dbLocal ??= startLocal().catch((error: unknown) => {
    delete cache.dbLocal;
    throw error;
  });
  return (await (await cache.dbLocal).query<T>(text, params)).rows;
}

export async function initDb(): Promise<void> {
  await sql("select 1 as ok");
}

async function startLocal(): Promise<PGlite> {
  const memory =
    process.env.CHESS_PGLITE_MEMORY === "1" ||
    process.env.NODE_ENV === "test" ||
    process.env.NODE_ENV === "production";
  const db = new PGlite(memory ? undefined : ".pglite");
  try {
    await db.exec("create table if not exists schema_migrations (name text primary key)");
    const done = new Set(
      (await db.query<{ name: string }>("select name from schema_migrations")).rows.map((r) => r.name),
    );
    const dirs = [
      resolve(process.cwd(), "migrations"),
      resolve(process.cwd(), "../migrations"),
      resolve(here, "../../../migrations"),
      resolve(here, "../../../../migrations"),
    ];
    let files: string[] = [];
    let dir = dirs[0]!;
    for (const candidate of dirs) {
      const listed = (await readdir(candidate).catch(() => [])).filter((f) => f.endsWith(".sql")).sort();
      if (listed.length > 0) {
        files = listed;
        dir = candidate;
        break;
      }
    }
    for (const file of files.filter((f) => !done.has(f))) {
      const migration = await readFile(resolve(dir, file), "utf8");
      await db.transaction(async (tx) => {
        await tx.exec(migration);
        await tx.query("insert into schema_migrations (name) values ($1)", [file]);
      });
    }
    return db;
  } catch (error) {
    await db.close().catch(() => undefined);
    throw error;
  }
}

void migrationsDir;
