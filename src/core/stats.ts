// Aggregations behind the reports. Pure functions over the log, like the XP engine.
import { addDays, type IsoDate } from "./dates.js";
import { type Habit, HABITS } from "./habits.js";
import { LATE, type Padel, type Value } from "./values.js";
import { bedtimeBand, type DayLog, type Log } from "./xp.js";
import { RULES } from "./xp.config.js";

/** How a habit's values over a period are summed up: a share of logged days, a count, minutes, or an average. */
export type Measure = "rate" | "count" | "minutes" | "average";

export function measureOf(habit: Habit): Measure {
  // Habits with a weekly target are judged by how many times they happened, not by share of days.
  if (RULES[habit.id]?.type === "weekly" && habit.kind === "yesno") return "count";
  switch (habit.kind) {
    case "meal":
    case "yesno":
    case "bedtime":
      return "rate";
    case "gym":
    case "padel":
      return "count";
    case "minutes":
      return "minutes";
    case "gt":
      return "average";
  }
}

/** A single day's contribution: 1 for the best answer, 0 for the worst, ok meals count half. */
function dayScore(habit: Habit, v: Value): number {
  switch (habit.kind) {
    case "meal":
      return v === "good" ? 1 : v === "ok" ? 0.5 : 0;
    case "yesno":
      return v === true ? 1 : 0;
    case "bedtime":
      return v !== LATE && bedtimeBand(v as string).xp > 0 ? 1 : 0; // before 01:00
    case "gym":
      return typeof v === "number" && v > 0 ? 1 : 0; // a session, whatever its score; 0 is "No"
    case "padel": {
      const p = v as Padel;
      return p.class + p.game + p.tournament;
    }
    default:
      return typeof v === "number" ? v : 0;
  }
}

export interface PeriodStat {
  /** null when nothing was logged in the period. */
  value: number | null;
  logged: number;
}

export function periodStat(habit: Habit, days: (DayLog | undefined)[]): PeriodStat {
  const values = days.map((d) => d?.[habit.id]).filter((v): v is Value => v !== undefined);
  if (!values.length) return { value: null, logged: 0 };
  const total = values.reduce<number>((sum, v) => sum + dayScore(habit, v), 0);
  const m = measureOf(habit);
  return { value: m === "rate" || m === "average" ? total / values.length : total, logged: values.length };
}

const monthOf = (date: IsoDate) => date.slice(0, 7);

function months(log: Log): string[] {
  const dates = [...log.keys()].sort();
  if (!dates.length) return [];
  const out: string[] = [];
  for (let m = monthOf(dates[0]!); m <= monthOf(dates.at(-1)!); ) {
    out.push(m);
    const [y, mo] = m.split("-").map(Number) as [number, number];
    m = mo === 12 ? `${y + 1}-01` : `${y}-${String(mo + 1).padStart(2, "0")}`;
  }
  return out;
}

function daysIn(log: Log, month: string): DayLog[] {
  return [...log].filter(([d]) => monthOf(d) === month).map(([, day]) => day);
}

export function monthly(log: Log, habit: Habit): ({ month: string } & PeriodStat)[] {
  return months(log).map((month) => ({ month, ...periodStat(habit, daysIn(log, month)) }));
}

export function padelMonthly(log: Log): { month: string; class: number; game: number; tournament: number }[] {
  return months(log).map((month) => {
    const out = { month, class: 0, game: 0, tournament: 0 };
    for (const day of daysIn(log, month)) {
      const p = day.padel as Padel | undefined;
      if (!p) continue;
      out.class += p.class;
      out.game += p.game;
      out.tournament += p.tournament;
    }
    return out;
  });
}

// ---- Bed time ----

export interface Night {
  date: IsoDate;
  time: string;
  /** Minutes after noon, so later nights are bigger. null for nights logged as just "Late". */
  minutes: number | null;
  /** The bed time band's label and colour, from the XP config. */
  band: string;
  colour: string;
}

export function nights(log: Log): Night[] {
  return [...log]
    .filter(([, day]) => typeof day.bedtime === "string")
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([date, day]) => {
      const time = day.bedtime as string;
      const [h = 0, m = 0] = time.split(":").map(Number);
      const band = bedtimeBand(time);
      return {
        date,
        time,
        minutes: time === LATE ? null : (h >= 12 ? h - 12 : h + 12) * 60 + m,
        band: band.label,
        colour: band.colour,
      };
    });
}

const SELF_CARE = HABITS.filter((h) => h.skill === "selfcare" && !h.archived);
const MEALS = HABITS.filter((h) => h.kind === "meal");
const GYM = HABITS.find((h) => h.id === "gym")!;

export interface NextDayRow {
  band: string;
  colour: string;
  nights: number;
  /** Averages over the days after those nights; null when none of those days had the data. */
  meals: number | null;
  selfCare: number | null;
  gym: number | null;
}

/** For each bed time band: how the day after went. Bed time is stored on that day, so it is the same date. */
export function nextDayEffect(log: Log): NextDayRow[] {
  const rule = RULES.bedtime;
  if (rule?.type !== "bedtime") return [];
  const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

  return [...rule.bands, rule.late].map((band) => {
    const next = nights(log)
      .filter((n) => n.band === band.label)
      .map((n) => log.get(n.date));
    const meals: number[] = [];
    const selfCare: number[] = [];
    const gym: number[] = [];
    for (const day of next) {
      if (!day) continue;
      for (const h of MEALS) if (day[h.id] !== undefined) meals.push(dayScore(h, day[h.id]!));
      for (const h of SELF_CARE) if (day[h.id] !== undefined) selfCare.push(dayScore(h, day[h.id]!));
      gym.push(dayScore(GYM, day[GYM.id] ?? 0));
    }
    return { band: band.label, colour: band.colour, nights: next.length, meals: avg(meals), selfCare: avg(selfCare), gym: avg(gym) };
  });
}

// ---- Weekly review ----

export interface Change {
  habitId: string;
  measure: Measure;
  before: number | null;
  after: number | null;
  /** Change scaled so different measures can be ranked together (about -1 to 1). */
  score: number;
}

export interface WeeklyReview {
  week: IsoDate;
  /** False when nothing at all was logged in the week or the one before, so there is nothing to compare. */
  comparable: boolean;
  improved: Change[];
  slipped: Change[];
  focus: { habitId: string; reason: string } | null;
}

/** Scale per measure: a full week of a count or the weekly minute target counts as 1. */
function scale(habit: Habit): number {
  const rule = RULES[habit.id];
  if (rule?.type === "weekly") return rule.target;
  if (rule?.type === "weeklyMinutes") return rule.targetMinutes;
  if (measureOf(habit) === "count") return 7;
  return 1;
}

/**
 * Compares the week starting `monday` with the one before. Only logged data counts: a week with
 * nothing logged is not compared at all, and a rate needs logged days in both weeks. Within a
 * logged week, a count or minutes habit with no entries counts as zero.
 */
export function weeklyReview(log: Log, monday: IsoDate, top = 3): WeeklyReview {
  const week = (start: IsoDate) => Array.from({ length: 7 }, (_, i) => log.get(addDays(start, i)));
  const thisWeek = week(monday);
  const lastWeek = week(addDays(monday, -7));
  const logged = (days: (DayLog | undefined)[]) => days.some((d) => d && Object.keys(d).length);
  if (!logged(thisWeek) || !logged(lastWeek)) return { week: monday, comparable: false, improved: [], slipped: [], focus: null };

  const changes: Change[] = [];
  for (const habit of HABITS) {
    if (habit.archived || !habit.skill) continue;
    const measure = measureOf(habit);
    const after = periodStat(habit, thisWeek);
    const before = periodStat(habit, lastWeek);
    const a = after.value ?? (measure === "rate" ? null : 0);
    const b = before.value ?? (measure === "rate" ? null : 0);
    if (a === null || b === null) continue;
    changes.push({ habitId: habit.id, measure, before: b, after: a, score: (a - b) / scale(habit) });
  }

  const improved = changes.filter((c) => c.score > 0).sort((x, y) => y.score - x.score).slice(0, top);
  const slipped = changes.filter((c) => c.score < 0).sort((x, y) => x.score - y.score).slice(0, top);

  let focus: WeeklyReview["focus"] = null;
  if (slipped[0]) focus = { habitId: slipped[0].habitId, reason: "slipped the most" };
  else {
    const short = Object.entries(RULES)
      .filter(([id, r]) => r.type === "weekly" || r.type === "weeklyMinutes")
      .map(([id]) => {
        const habit = HABITS.find((h) => h.id === id)!;
        const value = periodStat(habit, thisWeek).value ?? 0;
        return { id, gap: 1 - value / scale(habit) };
      })
      .sort((x, y) => y.gap - x.gap)[0];
    if (short && short.gap > 0) focus = { habitId: short.id, reason: "furthest from its weekly target" };
  }
  return { week: monday, comparable: true, improved, slipped, focus };
}
