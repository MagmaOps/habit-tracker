import { HABITS_BY_ID } from "../../core/habits.js";
import { validateValue } from "../../core/values.js";
import { type Db, readAll, replaceRange, type Rows } from "./index.js";

export const DUMP_FORMAT = "habit-tracker/1";

export interface Dump extends Rows {
  format: typeof DUMP_FORMAT;
  exportedAt: string;
}

export async function dump(db: Db, now = new Date()): Promise<Dump> {
  return { format: DUMP_FORMAT, exportedAt: now.toISOString(), ...(await readAll(db)) };
}

/** Checks every row before anything is written, so a bad file changes nothing. */
export function parseDump(text: string): Dump {
  const d = JSON.parse(text) as Partial<Dump>;
  if (d.format !== DUMP_FORMAT) throw new Error(`not a ${DUMP_FORMAT} dump (format: ${String(d.format)})`);
  if (!Array.isArray(d.entries) || !Array.isArray(d.notes)) throw new Error("dump must have entries and notes arrays");
  for (const e of d.entries) {
    const habit = HABITS_BY_ID.get(e.habitId);
    if (!habit) throw new Error(`unknown habit ${e.habitId} on ${e.date}`);
    const checked = validateValue(habit.kind, e.value);
    if (!checked.ok) throw new Error(`${e.date} ${e.habitId}: ${checked.error}`);
  }
  return d as Dump;
}

/** Loads a dump into an empty database, or over an existing one with `replace`. */
export async function load(db: Db, d: Dump, { replace = false } = {}) {
  if (!replace) {
    const existing = await readAll(db);
    if (existing.entries.length || existing.notes.length) {
      throw new Error(`database already has ${existing.entries.length} entries; pass --replace to overwrite everything`);
    }
  }
  return replaceRange(db, null, d);
}
