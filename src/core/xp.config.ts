// All XP numbers in one place. Draft values from the spec; tune freely, history is recomputed.
// Only logged entries count: a blank cell never earns or costs XP.

export type Rule =
  /** Judged each day: true earns `done`, an explicit false costs `missed`. */
  | { type: "daily"; done: number; missed: number }
  /**
   * Each session earns `done` right away (times minutes / `perMinutes` when set).
   * When the week ends, every session short of `target` costs `missedPerShort`.
   */
  | { type: "weekly"; target: number; done: number; missedPerShort: number }
  /**
   * Every full `perMinutes` earns `done` right away. When the week ends, every started
   * `shortStep` minutes short of `targetMinutes` costs `missedPerStep`.
   */
  | {
      type: "weeklyMinutes";
      targetMinutes: number;
      perMinutes: number;
      done: number;
      shortStep: number;
      missedPerStep: number;
    }
  | { type: "meal"; good: number; ok: number; bad: number }
  | { type: "padel"; class: number; game: number; tournament: number }
  /**
   * First band whose `before` is later than the bed time wins; `before: null` catches the rest.
   * `late` is for nights logged as just "Late" with no time.
   */
  | {
      type: "bedtime";
      bands: BedtimeBand[];
      late: BedtimeBand;
    };

export interface BedtimeBand {
  /** Upper bound (exclusive); null on the last band and on `late`. */
  before: string | null;
  label: string;
  xp: number;
  colour: string;
}

const meal: Rule = { type: "meal", good: 5, ok: 2, bad: -5 };
const selfCare: Rule = { type: "daily", done: 5, missed: -5 };
const supplement: Rule = { type: "daily", done: 2, missed: -2 };

export const RULES: Record<string, Rule> = {
  breakfast: meal,
  lunch: meal,
  dinner: meal,
  gym: { type: "weekly", target: 2, done: 30, missedPerShort: -30 },
  padel: { type: "padel", class: 10, game: 10, tournament: 15 },
  tooth_morning: selfCare,
  tooth_evening: selfCare,
  face_evening: selfCare,
  omega3: supplement,
  d3: supplement,
  creatine: supplement,
  magnesium: supplement,
  melatonin: supplement,
  cat_cleaning: { type: "daily", done: 5, missed: -10 },
  cat_water: { type: "weekly", target: 2, done: 5, missedPerShort: -5 },
  cat_walking: { type: "weekly", target: 3, done: 5, missedPerShort: -5 },
  book: { type: "weeklyMinutes", targetMinutes: 120, perMinutes: 5, done: 5, shortStep: 30, missedPerStep: -5 },
  friend_call: { type: "weekly", target: 4, done: 5, missedPerShort: -5 },
  bedtime: {
    type: "bedtime",
    bands: [
      { before: "00:00", label: "Before 00:00", xp: 15, colour: "green" },
      { before: "01:00", label: "00:00–00:59", xp: 8, colour: "lightgreen" },
      { before: "02:00", label: "01:00–01:59", xp: 0, colour: "orange" },
      { before: null, label: "02:00 or later", xp: -10, colour: "red" },
    ],
    late: { before: null, label: "Late (no time)", xp: -10, colour: "red" },
  },
};

/** Bed times earlier than this count towards the sleep target. */
export const SLEEP_TARGET_BEFORE = "01:00";

/**
 * A day hits its target when at least `min` of the habits are at their best: a Good meal,
 * a Yes, or a bed time before SLEEP_TARGET_BEFORE. A day that hits it earns `xp` for the skill;
 * missing it costs nothing, since the habits themselves already do. Judged only on days where
 * at least one of the habits was logged.
 */
export const DAILY_TARGETS = [
  { id: "nutrition", skill: "nutrition", habits: ["breakfast", "lunch", "dinner"], min: 2, xp: 5, label: "2 of 3 meals good" },
  { id: "selfcare", skill: "selfcare", habits: ["tooth_morning", "tooth_evening", "face_evening"], min: 2, xp: 5, label: "2 of 3 done" },
  {
    id: "supplements",
    skill: "supplements",
    habits: ["omega3", "d3", "creatine", "magnesium", "melatonin"],
    min: 4,
    xp: 5,
    label: "4 of 5 taken",
  },
  { id: "sleep", skill: "sleep", habits: ["bedtime"], min: 1, xp: 5, label: "in bed before 01:00" },
] as const;

export type DailyTarget = (typeof DAILY_TARGETS)[number];

/** Extra XP when every listed habit is at its best on the same day. */
export const BONUSES = [
  { id: "all_meals_good", habits: ["breakfast", "lunch", "dinner"], xp: 10 },
  { id: "all_self_care", habits: ["tooth_morning", "tooth_evening", "face_evening"], xp: 5 },
  { id: "all_supplements", habits: ["omega3", "d3", "creatine", "magnesium", "melatonin"], xp: 5 },
] as const;

/** Going from level n to n+1 costs base + step * (n - 1) XP. */
export const LEVEL_CURVE = { base: 100, step: 50 };
