import type { HabitKind } from "./habits.js";

export type Meal = "good" | "ok" | "bad";
export interface Padel {
  class: number;
  game: number;
  tournament: number;
}
export type Value = Meal | number | boolean | string | Padel;

/** Gym logged as "No": no session that day. A padel day with every count at 0 means the same. */
export const GYM_NONE = 0;
export const PADEL_NONE: Padel = { class: 0, game: 0, tournament: 0 };

/** Bed time logged without an exact time. */
export const LATE = "late";

const isCount = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 0;

/** Returns the value if it is valid for the kind, otherwise an error message. */
export function validateValue(kind: HabitKind, v: unknown): { ok: true; value: Value } | { ok: false; error: string } {
  const fail = (error: string) => ({ ok: false as const, error });
  switch (kind) {
    case "meal":
      return v === "good" || v === "ok" || v === "bad" ? { ok: true, value: v } : fail("meal must be good, ok or bad");
    case "gym":
      return Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 5
        ? { ok: true, value: v as number }
        : fail("gym must be 0 (no gym) or a score 1-5");
    case "yesno":
      return typeof v === "boolean" ? { ok: true, value: v } : fail("must be true or false");
    case "minutes":
      return isCount(v) ? { ok: true, value: v } : fail("minutes must be a whole number >= 0");
    case "gt":
      return typeof v === "number" && v >= 0 && v <= 3 ? { ok: true, value: v } : fail("GT must be 0-3");
    case "bedtime":
      return v === LATE || (typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v))
        ? { ok: true, value: v }
        : fail(`bed time must be HH:MM or "${LATE}"`);
    case "padel": {
      const p = v as Padel;
      return p && isCount(p.class) && isCount(p.game) && isCount(p.tournament)
        ? { ok: true, value: { class: p.class, game: p.game, tournament: p.tournament } }
        : fail("padel must be counts of class, game and tournament");
    }
  }
}

/** Did this entry count as a "done" session for a weekly target? */
export function isSession(kind: HabitKind, v: Value | undefined): boolean {
  if (v === undefined) return false;
  if (kind === "yesno") return v === true;
  if (kind === "gym") return typeof v === "number" && v > 0;
  if (kind === "minutes") return typeof v === "number" && v > 0;
  return false;
}
