import { addDays, type IsoDate } from "../core/dates.js";
import { HABITS, type Habit } from "../core/habits.js";
import { GYM_NONE, type Padel, PADEL_NONE, validateValue, type Value } from "../core/values.js";

export interface ImportEntry {
  date: IsoDate;
  habitId: string;
  value: Value;
}

export interface ImportProblem {
  row: number;
  col: number;
  label: string;
  cell: string;
  error: string;
}

export interface SheetImport {
  dates: IsoDate[];
  entries: ImportEntry[];
  notes: { date: IsoDate; text: string }[];
  /** Row labels that are not a known habit (blank labels and the weekday row are skipped silently). */
  unknownRows: string[];
  problems: ImportProblem[];
}

/** "20/7/26" -> "2026-07-20" */
export function parseSheetDate(s: string): IsoDate | null {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{2})$/.exec(s.trim());
  if (!m) return null;
  const [, d, mo, y] = m;
  return `20${y}-${mo!.padStart(2, "0")}-${d!.padStart(2, "0")}`;
}

/** "0h 26m" -> 26 */
export function parseDuration(s: string): number | null {
  const m = /^(\d+)h\s*(\d+)m$/.exec(s.trim());
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

const PADEL_TOKEN = /(session|ses|class|game|tournament|victory|defeat)(?:\s*x\s*(\d+))?/gi;

/**
 * "Ses x2 Game x1" -> { class: 2, game: 1, tournament: 0 }.
 * Session = class; Victory and Defeat = one plain game. Anything left over is an error.
 */
export function parsePadel(s: string): Padel | null {
  const out: Padel = { class: 0, game: 0, tournament: 0 };
  const rest = s.replace(PADEL_TOKEN, (_, word: string, n?: string) => {
    const count = n ? Number(n) : 1;
    const w = word.toLowerCase();
    if (w === "tournament") out.tournament += count;
    else if (w === "game" || w === "victory" || w === "defeat") out.game += count;
    else out.class += count;
    return "";
  });
  if (rest.replace(/[+\s]/g, "") !== "") return null;
  return out.class + out.game + out.tournament > 0 ? out : null;
}

/**
 * Returns undefined for a blank cell, the raw value, or an error string.
 * "none" is an explicit No for gym and padel, and blank for everything else.
 */
function parseCell(habit: Habit, cell: string): { value?: unknown; error?: string } {
  const s = cell.trim();
  if (s.toLowerCase() === "none") {
    if (habit.kind === "gym") return { value: GYM_NONE };
    if (habit.kind === "padel") return { value: PADEL_NONE };
    return {};
  }
  if (s === "") return {};
  switch (habit.kind) {
    case "meal":
      return { value: s.toLowerCase() };
    case "yesno":
      if (/^yes$/i.test(s)) return { value: true };
      if (/^no$/i.test(s)) return { value: false };
      return { error: "expected Yes or No" };
    case "gym":
    case "gt":
      return /^\d+(\.\d+)?$/.test(s) ? { value: Number(s) } : { error: "expected a number" };
    case "minutes": {
      const min = parseDuration(s);
      return min === null ? { error: 'expected a duration like "0h 26m"' } : { value: min };
    }
    case "bedtime": {
      const m = /^(\d{1,2}):(\d{2})$/.exec(s);
      return m ? { value: `${m[1]!.padStart(2, "0")}:${m[2]}` } : { error: 'expected a time like "0:45"' };
    }
    case "padel": {
      const p = parsePadel(s);
      return p ? { value: p } : { error: "unrecognised padel text" };
    }
  }
}

/**
 * Turns the "notes" tab export into entries. Row 1 holds dates from column B,
 * column A holds habit names. In the sheet a bed time sits on the evening the night started; the app
 * files it on the day you woke up, so it moves one day later.
 */
export function parseSheet(rows: string[][], habits: readonly Habit[] = HABITS): SheetImport {
  const byLabel = new Map(habits.map((h) => [h.csvName.trim().toLowerCase(), h]));
  const header = rows[0] ?? [];
  const dateOf: (IsoDate | null)[] = header.map((c, i) => (i === 0 ? null : parseSheetDate(c)));
  const result: SheetImport = {
    dates: dateOf.filter((d): d is IsoDate => d !== null),
    entries: [],
    notes: [],
    unknownRows: [],
    problems: [],
  };

  rows.slice(1).forEach((row, r) => {
    const label = (row[0] ?? "").trim();
    if (!label) return;
    if (label.toLowerCase() === "comment") {
      row.forEach((cell, c) => {
        const date = dateOf[c];
        if (date && cell.trim()) result.notes.push({ date, text: cell.trim() });
      });
      return;
    }
    const habit = byLabel.get(label.toLowerCase());
    if (!habit) {
      result.unknownRows.push(label);
      return;
    }
    row.forEach((cell, c) => {
      const date = dateOf[c];
      if (!date) return;
      const problem = (error: string) => result.problems.push({ row: r + 2, col: c + 1, label, cell, error });
      const parsed = parseCell(habit, cell);
      if (parsed.error) return problem(parsed.error);
      if (parsed.value === undefined) return;
      const checked = validateValue(habit.kind, parsed.value);
      if (!checked.ok) return problem(checked.error);
      const entryDate = habit.kind === "bedtime" ? addDays(date, 1) : date;
      result.entries.push({ date: entryDate, habitId: habit.id, value: checked.value });
    });
  });
  return result;
}
