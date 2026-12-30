import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";
import { and, eq, gte, lte } from "drizzle-orm";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import type { IsoDate } from "../../core/dates.js";
import type { Value } from "../../core/values.js";
import type { DayLog, Log } from "../../core/xp.js";
import { entries, notes } from "./schema.js";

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

export type Db = ReturnType<typeof openDb>;

/** Opens (or creates) the database file and applies pending migrations. Pass ":memory:" in tests. */
export function openDb(file: string) {
  const sqlite = new Database(file);
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("foreign_keys = ON");
  const db = drizzle(sqlite);
  migrate(db, { migrationsFolder: path.join(projectRoot(), "drizzle") });
  return Object.assign(db, { close: () => sqlite.close(), ping: () => sqlite.prepare("select 1").get() });
}

export function readLog(db: Db, range?: { from: IsoDate; to: IsoDate }): Map<IsoDate, DayLog> {
  const rows = range
    ? db.select().from(entries).where(and(gte(entries.date, range.from), lte(entries.date, range.to))).all()
    : db.select().from(entries).all();
  const log = new Map<IsoDate, Record<string, Value>>();
  for (const r of rows) {
    const day = log.get(r.date) ?? {};
    day[r.habitId] = r.value as Value;
    log.set(r.date, day);
  }
  return log satisfies Log;
}

/** Sets a value, or clears it when value is null. */
export function writeEntry(db: Db, date: IsoDate, habitId: string, value: Value | null): void {
  if (value === null) {
    db.delete(entries).where(and(eq(entries.date, date), eq(entries.habitId, habitId))).run();
    return;
  }
  const updatedAt = new Date().toISOString();
  db.insert(entries)
    .values({ date, habitId, value, updatedAt })
    .onConflictDoUpdate({ target: [entries.date, entries.habitId], set: { value, updatedAt } })
    .run();
}

/**
 * Replaces every entry and note in [from, to] with the given ones, in one transaction.
 * Returns how many existing rows were removed first.
 */
export function replaceRange(
  db: Db,
  range: { from: IsoDate; to: IsoDate },
  rows: { entries: { date: IsoDate; habitId: string; value: Value }[]; notes: { date: IsoDate; text: string }[] },
): { removedEntries: number; removedNotes: number } {
  const updatedAt = new Date().toISOString();
  return db.transaction((tx) => {
    const removedEntries = tx
      .delete(entries)
      .where(and(gte(entries.date, range.from), lte(entries.date, range.to)))
      .run().changes;
    const removedNotes = tx
      .delete(notes)
      .where(and(gte(notes.date, range.from), lte(notes.date, range.to)))
      .run().changes;
    for (const e of rows.entries) tx.insert(entries).values({ ...e, updatedAt }).run();
    for (const n of rows.notes) tx.insert(notes).values(n).run();
    return { removedEntries, removedNotes };
  });
}

export function readNotes(db: Db, range: { from: IsoDate; to: IsoDate }): Record<IsoDate, string> {
  const rows = db.select().from(notes).where(and(gte(notes.date, range.from), lte(notes.date, range.to))).all();
  return Object.fromEntries(rows.map((r) => [r.date, r.text]));
}

export function writeNote(db: Db, date: IsoDate, text: string): void {
  if (!text.trim()) {
    db.delete(notes).where(eq(notes.date, date)).run();
    return;
  }
  db.insert(notes).values({ date, text }).onConflictDoUpdate({ target: notes.date, set: { text } }).run();
}
