export const SKILLS = ["nutrition", "athlete", "selfcare", "supplements", "cats", "mind", "social", "sleep"] as const;
export type SkillId = (typeof SKILLS)[number];

export const SKILL_NAMES: Record<SkillId, string> = {
  nutrition: "Nutrition",
  athlete: "Athlete",
  selfcare: "Self-care",
  supplements: "Supplements",
  cats: "Cats",
  mind: "Mind",
  social: "Social",
  sleep: "Sleep",
};

/**
 * How a habit is entered and stored:
 * - meal: "good" | "ok" | "bad"
 * - gym: score 1-5 for a session, or 0 for "No"
 * - padel: activity counts per type
 * - yesno: true | false
 * - minutes: number of minutes
 * - bedtime: "HH:MM", stored on the day you woke up (the night before that date), like sleep trackers
 * - gt: number, never affects XP
 */
export type HabitKind = "meal" | "gym" | "padel" | "yesno" | "minutes" | "bedtime" | "gt";

export interface Habit {
  id: string;
  name: string;
  skill: SkillId | null;
  kind: HabitKind;
  /** Row label in the Google Sheet export. */
  csvName: string;
  /** Kept for history and reports, hidden from the daily view. */
  archived?: boolean;
}

const h = (id: string, name: string, skill: SkillId | null, kind: HabitKind, csvName = name): Habit => ({
  id,
  name,
  skill,
  kind,
  csvName,
});
const archived = (id: string, name: string, kind: HabitKind): Habit => ({ ...h(id, name, null, kind), archived: true });

export const HABITS: readonly Habit[] = [
  h("breakfast", "Breakfast", "nutrition", "meal"),
  h("lunch", "Lunch", "nutrition", "meal"),
  h("dinner", "Dinner", "nutrition", "meal"),
  h("gym", "Gym", "athlete", "gym"),
  h("padel", "Padel", "athlete", "padel"),
  h("tooth_morning", "Toothbrushing morning", "selfcare", "yesno"),
  h("tooth_evening", "Toothbrushing evening", "selfcare", "yesno"),
  h("face_evening", "Evening face care", "selfcare", "yesno", "Evening Face care"),
  h("omega3", "Omega-3", "supplements", "yesno"),
  h("d3", "D3", "supplements", "yesno"),
  h("creatine", "Creatine", "supplements", "yesno"),
  h("magnesium", "Magnesium", "supplements", "yesno"),
  h("melatonin", "Melatonin", "supplements", "yesno"),
  h("cat_water", "Water refill", "cats", "yesno", "Cat water refil"),
  h("cat_cleaning", "Cleaning", "cats", "yesno", "Cat cleaning"),
  h("cat_walking", "Walking", "cats", "yesno", "Cat walking"),
  h("book", "Book reading", "mind", "minutes"),
  h("friend_call", "Friend call", "social", "yesno"),
  h("bedtime", "Bed time", "sleep", "bedtime"),
  h("gt", "GT", null, "gt"),
  archived("cardio", "Cardio", "yesno"),
  archived("devops", "DevOps Learning", "minutes"),
  archived("morning_spf", "Morning SPF", "yesno"),
  archived("dry_clean", "Dry clean", "yesno"),
  archived("wet_clean", "Wet clean", "yesno"),
  archived("surface_clean", "Surface clean", "yesno"),
  archived("gaming", "Gaming", "minutes"),
  archived("instagram", "Instagram", "minutes"),
  archived("youtube", "Youtube", "minutes"),
];

export const HABITS_BY_ID: ReadonlyMap<string, Habit> = new Map(HABITS.map((x) => [x.id, x]));
