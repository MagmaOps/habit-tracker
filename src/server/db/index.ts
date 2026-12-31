import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { and, eq, gte, lte } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import pg from "pg";
import type { IsoDate } from "../../core/dates.js";
import type { Value } from "../../core/values.js";
import type { DayLog, Log } from "../../core/xp.js";
import * as schema from "./schema.js";

const { entries, notes } = schema;

/** The project root holds package.json and the drizzle/ migrations, in dev and in dist. */
function projectRoot(): string {
  let dir = path.dirname(fileURLToPath(import.meta.url));
  while (!fs.existsSync(path.join(dir, "package.json"))) {
    const parent = path.dirname(dir);
    if (parent === dir) throw new Error("package.json not found above " + fileURLToPath(import.meta.url));
    dir = parent;
  }
  return dir;
}

const migrationsFolder = () => path.join(projectRoot(), "drizzle");

/** Any number held by this app; makes concurrent pods run migrations one at a time. */
const MIGRATION_LOCK = 72_616_001;

export type Db = PgDatabase<PgQueryResultHKT, typeof schema> & {
  close: () => Promise<void>;
  ping: () => Promise<void>;
};

/**
 * Connects to Postgres and applies pending migrations. Pass ":memory:" for an in-process
 * PGlite database (tests); PGlite is a dev dependency and is only loaded then.
 */
export async function openDb(url: string): Promise<Db> {
  if (url === ":memory:") {
    const { PGlite } = await import("@electric-sql/pglite");
    const { drizzle: drizzlePglite } = await import("drizzle-orm/pglite");
    const { migrate: migratePglite } = await import("drizzle-orm/pglite/migrator");
    const client = new PGlite();
    const db = drizzlePglite(client, { schema });
    await migratePglite(db, { migrationsFolder: migrationsFolder() });
    return Object.assign(db, {
      close: () => client.close(),
      ping: async () => void (await client.query("select 1")),
    }) as unknown as Db;
  }

  const pool = new pg.Pool({ connectionString: url, max: 5 });
  const conn = await pool.connect();
  try {
    await conn.query("select pg_advisory_lock($1)", [MIGRATION_LOCK]);
    await migrate(drizzle(conn), { migrationsFolder: migrationsFolder() });
  } finally {
    await conn.query("select pg_advisory_unlock($1)", [MIGRATION_LOCK]).catch(() => {});
    conn.release();
  }
  const db = drizzle(pool, { schema });
  return Object.assign(db, {
    close: () => pool.end(),
    ping: async () => void (await pool.query("select 1")),
  }) as unknown as Db;
}

export async function readLog(db: Db, range?: { from: IsoDate; to: IsoDate }): Promise<Map<IsoDate, DayLog>> {
  const rows = range
    ? await db.select().from(entries).where(and(gte(entries.date, range.from), lte(entries.date, range.to)))
    : await db.select().from(entries);
  const log = new Map<IsoDate, Record<string, Value>>();
  for (const r of rows) {
    const day = log.get(r.date) ?? {};
    day[r.habitId] = r.value as Value;
    log.set(r.date, day);
  }
  return log satisfies Log;
}

/** Sets a value, or clears it when value is null. */
export async function writeEntry(db: Db, date: IsoDate, habitId: string, value: Value | null): Promise<void> {
  if (value === null) {
    await db.delete(entries).where(and(eq(entries.date, date), eq(entries.habitId, habitId)));
    return;
  }
  const updatedAt = new Date().toISOString();
  await db
    .insert(entries)
    .values({ date, habitId, value, updatedAt })
    .onConflictDoUpdate({ target: [entries.date, entries.habitId], set: { value, updatedAt } });
}

export interface Rows {
  entries: { date: IsoDate; habitId: string; value: Value; updatedAt?: string }[];
  notes: { date: IsoDate; text: string }[];
}

/**
 * Replaces every entry and note in [from, to] with the given ones, in one transaction.
 * Pass no range to replace everything. Returns how many existing rows were removed first.
 */
export async function replaceRange(
  db: Db,
  range: { from: IsoDate; to: IsoDate } | null,
  rows: Rows,
): Promise<{ removedEntries: number; removedNotes: number }> {
  const now = new Date().toISOString();
  return db.transaction(async (tx) => {
    const removedEntries = await tx
      .delete(entries)
      .where(range ? and(gte(entries.date, range.from), lte(entries.date, range.to)) : undefined)
      .returning({ date: entries.date });
    const removedNotes = await tx
      .delete(notes)
      .where(range ? and(gte(notes.date, range.from), lte(notes.date, range.to)) : undefined)
      .returning({ date: notes.date });
    // Batches keep each statement well under Postgres' parameter limit.
    const all = rows.entries.map((e) => ({ ...e, updatedAt: e.updatedAt ?? now }));
    for (let i = 0; i < all.length; i += 500) await tx.insert(entries).values(all.slice(i, i + 500));
    if (rows.notes.length) await tx.insert(notes).values(rows.notes);
    return { removedEntries: removedEntries.length, removedNotes: removedNotes.length };
  });
}

/** Everything in the database, for backups and moving between databases. */
export async function readAll(db: Db): Promise<Required<Rows>> {
  const e = await db.select().from(entries).orderBy(entries.date, entries.habitId);
  const n = await db.select().from(notes).orderBy(notes.date);
  return { entries: e.map((r) => ({ ...r, value: r.value as Value })), notes: n };
}

export async function readNotes(db: Db, range: { from: IsoDate; to: IsoDate }): Promise<Record<IsoDate, string>> {
  const rows = await db.select().from(notes).where(and(gte(notes.date, range.from), lte(notes.date, range.to)));
  return Object.fromEntries(rows.map((r) => [r.date, r.text]));
}

export async function writeNote(db: Db, date: IsoDate, text: string): Promise<void> {
  if (!text.trim()) {
    await db.delete(notes).where(eq(notes.date, date));
    return;
  }
  await db.insert(notes).values({ date, text }).onConflictDoUpdate({ target: notes.date, set: { text } });
}
