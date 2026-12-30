import { fromMs, type IsoDate } from "../core/dates.js";
import type { Habit } from "../core/habits.js";
import { GYM_NONE, LATE, type Padel, type Value } from "../core/values.js";
import { bedtimeBand } from "../core/xp.js";
import type { Rule } from "../core/xp.config.js";

/** Cell colours, matching the sheet. Defined as CSS classes in styles.css. */
export type Tone = "good" | "ok" | "bad" | "class" | "tournament" | "orange" | "red" | "plain";

export interface CellView {
  text: string;
  tone: Tone;
  title?: string;
}

const BAND_TONE: Record<string, Tone> = {
  green: "good",
  lightgreen: "ok",
  yellow: "bad",
  orange: "orange",
  red: "red",
};

export function padelSummary(p: Padel, long = false): string {
  const parts: [string, string, number][] = [
    ["C", "Class", p.class],
    ["G", "Game", p.game],
    ["T", "Tournament", p.tournament],
  ];
  return parts
    .filter(([, , n]) => n > 0)
    .map(([short, name, n]) => (long ? `${name} ${n}` : `${short}${n}`))
    .join(long ? ", " : " ");
}

/** What a filled cell shows. Blank cells are not passed here. */
export function cellView(habit: Habit, v: Value): CellView {
  switch (habit.kind) {
    case "meal":
      return v === "good" ? { text: "Good", tone: "good" } : v === "ok" ? { text: "ok", tone: "ok" } : { text: "Bad", tone: "bad" };
    case "gym":
      return v === GYM_NONE ? { text: "No", tone: "bad", title: "No gym" } : { text: String(v), tone: "good", title: `Gym, score ${v}` };
    case "yesno":
      return v ? { text: "Yes", tone: "good" } : { text: "No", tone: "bad" };
    case "minutes":
      return { text: `${v}m`, tone: (v as number) > 0 ? "good" : "bad" };
    case "bedtime": {
      const band = bedtimeBand(v as string);
      return { text: v === LATE ? "Late" : (v as string), tone: BAND_TONE[band.colour] ?? "plain" };
    }
    case "padel": {
      const p = v as Padel;
      if (p.class + p.game + p.tournament === 0) return { text: "No", tone: "bad", title: "No padel" };
      return { text: padelSummary(p), tone: p.tournament > 0 ? "tournament" : "class", title: padelSummary(p, true) };
    }
    case "gt":
      return { text: String(v), tone: "plain" };
  }
}

export function targetLabel(rule: Rule | undefined): string {
  if (rule?.type === "weekly") return `${rule.target}×/wk`;
  if (rule?.type === "weeklyMinutes") return `${rule.targetMinutes} min/wk`;
  return "";
}

/**
 * Reads a typed 24-hour time: "23:30", "0:45", "0045", "23.30" or just "1".
 * Returns "HH:MM", or null when it is not a valid time.
 */
export function parseTime(s: string): string | null {
  const m = /^(\d{1,2})(?:[:.]?(\d{2}))?$/.exec(s.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2] ?? 0);
  if (h > 23 || min > 59) return null;
  return `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
}

/** Local calendar date, not UTC: the day the owner sees on their clock. */
export function localToday(now = new Date()): IsoDate {
  return fromMs(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
}

const DAY_NAMES = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function dayLabel(date: IsoDate) {
  const d = new Date(`${date}T00:00:00Z`);
  return { weekday: DAY_NAMES[(d.getUTCDay() + 6) % 7]!, day: d.getUTCDate(), month: MONTHS[d.getUTCMonth()]! };
}
