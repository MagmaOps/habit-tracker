import { addDays, eachDay, type IsoDate, weekdayIndex } from "./dates.js";
import { HABITS_BY_ID, SKILLS, type SkillId } from "./habits.js";
import { isSession, LATE, type Padel, type Value } from "./values.js";
import { BONUSES, DAILY_TARGETS, type DailyTarget, LEVEL_CURVE, RULES, type Rule, SLEEP_TARGET_BEFORE } from "./xp.config.js";

export type DayLog = Readonly<Record<string, Value>>;
export type Log = ReadonlyMap<IsoDate, DayLog>;

type SkillXp = Record<SkillId, number>;
const zero = (): SkillXp => Object.fromEntries(SKILLS.map((s) => [s, 0])) as SkillXp;

// ---- Levels ----

export interface LevelInfo {
  level: number;
  /** XP earned inside the current level. */
  into: number;
  /** XP the current level costs in total. */
  needed: number;
}

export function levelFor(xp: number, curve = LEVEL_CURVE): LevelInfo {
  let level = 1;
  let left = xp;
  let needed = curve.base;
  while (left >= needed) {
    left -= needed;
    level++;
    needed = curve.base + curve.step * (level - 1);
  }
  return { level, into: left, needed };
}

// ---- Bed time ----

/** Minutes since noon, so 23:30 < 00:30 < 04:00. */
function nightMinutes(time: string): number {
  const [h = 0, m = 0] = time.split(":").map(Number);
  return (h >= 12 ? h - 12 : h + 12) * 60 + m;
}

export function bedtimeBand(time: string, rule = RULES.bedtime) {
  if (rule?.type !== "bedtime") throw new Error("bedtime rule missing");
  if (time === LATE) return rule.late;
  const t = nightMinutes(time);
  const band = rule.bands.find((b) => b.before === null || t < nightMinutes(b.before));
  if (!band) throw new Error("bedtime bands must end with before: null");
  return band;
}

// ---- One day ----

function ruleXp(rule: Rule, v: Value): number {
  switch (rule.type) {
    case "daily":
      return v === true ? rule.done : v === false ? rule.missed : 0;
    case "weekly":
      return v === true || (typeof v === "number" && v > 0) ? rule.done : 0;
    case "weeklyMinutes":
      return typeof v === "number" ? Math.floor(v / rule.perMinutes) * rule.done : 0;
    case "meal":
      return v === "good" || v === "ok" || v === "bad" ? rule[v] : 0;
    case "padel": {
      const p = v as Padel;
      return p.class * rule.class + p.game * rule.game + p.tournament * rule.tournament;
    }
    case "bedtime":
      return typeof v === "string" ? bedtimeBand(v, rule).xp : 0;
  }
}

const isBest = (v: Value | undefined) => v === true || v === "good";

/** A value that counts towards a daily target: a Good meal, a Yes, or a bed time before the sleep target. */
export function onTarget(habitId: string, v: Value | undefined): boolean {
  if (HABITS_BY_ID.get(habitId)?.kind === "bedtime") {
    return typeof v === "string" && v !== LATE && nightMinutes(v) < nightMinutes(SLEEP_TARGET_BEFORE);
  }
  return isBest(v);
}

export interface DailyTargetStatus {
  id: DailyTarget["id"];
  done: number;
  total: number;
  /** How many of the habits were logged that day; a day with none logged is not judged. */
  logged: number;
  met: boolean;
}

export function dailyTargetStatus(day: DayLog | undefined, target: DailyTarget): DailyTargetStatus {
  const done = target.habits.filter((id) => onTarget(id, day?.[id])).length;
  const logged = target.habits.filter((id) => day?.[id] !== undefined).length;
  return { id: target.id, done, total: target.habits.length, logged, met: done >= target.min };
}

export interface WeekDailyTarget {
  id: DailyTarget["id"];
  label: string;
  xp: number;
  /** Days this week the target was met, out of the days it was judged. */
  met: number;
  judged: number;
}

export function weekDailyTargets(log: Log, monday: IsoDate, targets: readonly DailyTarget[] = DAILY_TARGETS): WeekDailyTarget[] {
  const week = Array.from({ length: 7 }, (_, i) => log.get(addDays(monday, i)));
  return targets.map((t) => {
    const days = week.map((d) => dailyTargetStatus(d, t)).filter((s) => s.logged > 0);
    return { id: t.id, label: t.label, xp: t.xp, met: days.filter((s) => s.met).length, judged: days.length };
  });
}

/** XP a single day earns per skill, before weekly judging. Blank entries earn and cost nothing. */
export function dayXp(
  day: DayLog | undefined,
  rules = RULES,
  bonuses = BONUSES,
  targets: readonly DailyTarget[] = DAILY_TARGETS,
): SkillXp {
  const out = zero();
  if (!day) return out;
  for (const [habitId, v] of Object.entries(day)) {
    const skill = HABITS_BY_ID.get(habitId)?.skill;
    const rule = rules[habitId];
    if (skill && rule) out[skill] += ruleXp(rule, v);
  }
  for (const b of bonuses) {
    const skill = HABITS_BY_ID.get(b.habits[0])?.skill;
    if (skill && b.habits.every((id) => isBest(day[id]))) out[skill] += b.xp;
  }
  for (const t of targets) if (dailyTargetStatus(day, t).met) out[t.skill] += t.xp;
  return out;
}

/** Penalties for weekly targets missed in one Monday-Sunday week. */
export function weekPenalty(week: (DayLog | undefined)[], rules = RULES): SkillXp {
  const out = zero();
  for (const [habitId, rule] of Object.entries(rules)) {
    const habit = HABITS_BY_ID.get(habitId);
    if (!habit?.skill) continue;
    if (rule.type === "weekly") {
      const sessions = week.filter((d) => isSession(habit.kind, d?.[habitId])).length;
      out[habit.skill] += Math.max(0, rule.target - sessions) * rule.missedPerShort;
    } else if (rule.type === "weeklyMinutes") {
      const minutes = week.reduce((sum, d) => sum + (typeof d?.[habitId] === "number" ? (d[habitId] as number) : 0), 0);
      const short = Math.max(0, rule.targetMinutes - minutes);
      out[habit.skill] += Math.ceil(short / rule.shortStep) * rule.missedPerStep;
    }
  }
  return out;
}

export interface WeekProgress {
  habitId: string;
  done: number;
  target: number;
  unit: "times" | "min";
}

/** How far each weekly target is in the week starting `monday`. */
export function weekProgress(log: Log, monday: IsoDate, rules = RULES): WeekProgress[] {
  const week = Array.from({ length: 7 }, (_, i) => log.get(addDays(monday, i)));
  const out: WeekProgress[] = [];
  for (const [habitId, rule] of Object.entries(rules)) {
    const habit = HABITS_BY_ID.get(habitId);
    if (!habit) continue;
    if (rule.type === "weekly") {
      const done = week.filter((d) => isSession(habit.kind, d?.[habitId])).length;
      out.push({ habitId, done, target: rule.target, unit: "times" });
    } else if (rule.type === "weeklyMinutes") {
      const done = week.reduce((sum, d) => sum + (typeof d?.[habitId] === "number" ? (d[habitId] as number) : 0), 0);
      out.push({ habitId, done, target: rule.targetMinutes, unit: "min" });
    }
  }
  return out;
}

// ---- Replay ----

export interface SkillState extends LevelInfo {
  xp: number;
  peakLevel: number;
}

export interface Replay {
  skills: Record<SkillId, SkillState>;
  overall: SkillState;
  /** XP per skill at the end of each day, from launch to today. */
  series: { date: IsoDate; xp: SkillXp }[];
}

export interface ReplayOptions {
  launchDate: IsoDate;
  today: IsoDate;
  rules?: Record<string, Rule>;
  bonuses?: typeof BONUSES;
  curve?: typeof LEVEL_CURVE;
}

/**
 * Rebuilds every skill from the log. Days before launch earn nothing.
 * A week is judged on its Sunday, once that Sunday is in the past.
 * Skill XP is clamped at 0 after each day.
 */
export function replay(log: Log, opts: ReplayOptions): Replay {
  const { launchDate, today, rules = RULES, bonuses = BONUSES, curve = LEVEL_CURVE } = opts;
  const xp = zero();
  const peak = Object.fromEntries(SKILLS.map((s) => [s, 1])) as SkillXp;
  let overallPeak = 1;
  const series: Replay["series"] = [];

  if (today >= launchDate) {
    for (const date of eachDay(launchDate, today)) {
      const delta = dayXp(log.get(date), rules, bonuses);
      if (weekdayIndex(date) === 6 && date < today) {
        const week = Array.from({ length: 7 }, (_, i) => log.get(addDays(date, i - 6)));
        const pen = weekPenalty(week, rules);
        for (const s of SKILLS) delta[s] += pen[s];
      }
      for (const s of SKILLS) {
        xp[s] = Math.max(0, xp[s] + delta[s]);
        peak[s] = Math.max(peak[s], levelFor(xp[s], curve).level);
      }
      overallPeak = Math.max(overallPeak, levelFor(total(xp), curve).level);
      series.push({ date, xp: { ...xp } });
    }
  }

  const state = (value: number, peakLevel: number): SkillState => ({ xp: value, peakLevel, ...levelFor(value, curve) });
  return {
    skills: Object.fromEntries(SKILLS.map((s) => [s, state(xp[s], peak[s])])) as Record<SkillId, SkillState>,
    overall: state(total(xp), overallPeak),
    series,
  };
}

const total = (xp: SkillXp) => SKILLS.reduce((sum, s) => sum + xp[s], 0);
