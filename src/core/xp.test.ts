import { describe, expect, it } from "vitest";
import { addDays } from "./dates.js";
import { LATE } from "./values.js";
import { bedtimeBand, dailyTargetStatus, dayXp, type DayLog, levelFor, replay, weekDailyTargets, weekPenalty, weekProgress } from "./xp.js";
import { DAILY_TARGETS } from "./xp.config.js";

const LAUNCH = "2027-01-04"; // Monday
const SUNDAY = "2027-01-10";

/** A week where every weekly target is met, so only the days under test move XP. */
const targetsMet = (): Map<string, DayLog> =>
  new Map<string, DayLog>([
    [LAUNCH, { gym: 3, cat_water: true, cat_walking: true, book: 40, friend_call: true }],
    [addDays(LAUNCH, 1), { gym: 3, cat_water: true, cat_walking: true, book: 40, friend_call: true }],
    [addDays(LAUNCH, 2), { cat_walking: true, book: 40, friend_call: true }],
    [addDays(LAUNCH, 3), { friend_call: true }],
  ]);

describe("levelFor", () => {
  it("costs 100, then 150, then 200", () => {
    expect(levelFor(0)).toEqual({ level: 1, into: 0, needed: 100 });
    expect(levelFor(99).level).toBe(1);
    expect(levelFor(100)).toEqual({ level: 2, into: 0, needed: 150 });
    expect(levelFor(249).level).toBe(2);
    expect(levelFor(250).level).toBe(3);
    expect(levelFor(450).level).toBe(4);
  });
});

describe("bedtimeBand", () => {
  it.each([
    ["23:20", 15],
    ["12:00", 15],
    ["23:59", 15],
    ["00:00", 8],
    ["00:59", 8],
    ["01:00", 0],
    ["01:59", 0],
    ["02:00", -10],
    ["04:10", -10],
    ["11:59", -10],
  ])("%s gives %i XP", (time, xp) => {
    expect(bedtimeBand(time).xp).toBe(xp);
  });

  it("colours 01:00-01:59 orange and 02:00 or later red", () => {
    expect(bedtimeBand("01:30").colour).toBe("orange");
    expect(bedtimeBand("02:00").colour).toBe("red");
    expect(bedtimeBand("00:30").colour).toBe("lightgreen");
  });

  it("scores a night logged as Late in red", () => {
    expect(bedtimeBand(LATE)).toMatchObject({ xp: -10, colour: "red", label: "Late (no time)" });
    expect(dayXp({ bedtime: LATE }).sleep).toBe(-10);
  });
});

describe("dayXp", () => {
  it("scores meals, the all-good bonus and the daily target", () => {
    expect(dayXp({ breakfast: "good", lunch: "ok", dinner: "bad" }).nutrition).toBe(5 + 2 - 5);
    expect(dayXp({ breakfast: "good", lunch: "good", dinner: "bad" }).nutrition).toBe(10 - 5 + 5);
    expect(dayXp({ breakfast: "good", lunch: "good", dinner: "good" }).nutrition).toBe(15 + 10 + 5);
  });

  it("gives the sleep target only for a bed time before 02:00", () => {
    expect(dayXp({ bedtime: "00:30" }).sleep).toBe(8 + 5);
    expect(dayXp({ bedtime: "01:10" }).sleep).toBe(0 + 5);
    expect(dayXp({ bedtime: "02:10" }).sleep).toBe(-10);
  });

  it("gives self-care and supplement bonuses only when every item is done, targets when enough are", () => {
    expect(dayXp({ tooth_morning: true, tooth_evening: true, face_evening: true }).selfcare).toBe(15 + 5 + 5);
    expect(dayXp({ tooth_morning: true, tooth_evening: true, face_evening: false }).selfcare).toBe(10 - 5 + 5);
    expect(dayXp({ tooth_morning: true, tooth_evening: false, face_evening: false }).selfcare).toBe(5 - 10);
    const all = { omega3: true, d3: true, creatine: true, magnesium: true, melatonin: true };
    expect(dayXp(all).supplements).toBe(10 + 5 + 5);
    expect(dayXp({ ...all, d3: false }).supplements).toBe(8 - 2 + 5);
  });

  it("treats blank entries as no penalty", () => {
    expect(dayXp({})).toEqual(dayXp(undefined));
    expect(Object.values(dayXp({ breakfast: "good" })).reduce((a, b) => a + b)).toBe(5);
  });

  it("scores padel per activity with no cap", () => {
    expect(dayXp({ padel: { class: 1, game: 2, tournament: 0 } }).athlete).toBe(30);
    expect(dayXp({ padel: { class: 2, game: 4, tournament: 1 } }).athlete).toBe(75);
  });

  it("gives gym and weekly habits their done XP right away, and no daily penalty for No", () => {
    expect(dayXp({ gym: 4 }).athlete).toBe(30);
    expect(dayXp({ gym: 0 }).athlete).toBe(0); // gym logged as No
    expect(dayXp({ padel: { class: 0, game: 0, tournament: 0 } }).athlete).toBe(0);
    expect(dayXp({ friend_call: false }).social).toBe(0);
    expect(dayXp({ book: 27 }).mind).toBe(25);
  });

  it("ignores GT and archived habits", () => {
    expect(dayXp({ gt: 3, cardio: true, devops: 60 })).toEqual(dayXp(undefined));
  });
});

describe("weekPenalty", () => {
  it("costs XP per session short of the target", () => {
    const week: DayLog[] = [{ gym: 3 }, { book: 10 }, { book: 0 }, { friend_call: true }, {}, {}, {}];
    const pen = weekPenalty(week);
    expect(pen.athlete).toBe(-30); // 1 of 2 gym
    expect(weekPenalty([{ gym: 3 }, { gym: 0 }]).athlete).toBe(-30); // a No is not a session
    expect(pen.mind).toBe(-20); // 10 of 120 min: 110 short = 4 started steps of 30
    expect(pen.social).toBe(-15); // 1 of 4 calls
    expect(pen.cats).toBe(-2 * 5 - 3 * 5); // water 0/2, walking 0/3
  });

  it("judges reading by total minutes, however they are spread", () => {
    expect(weekPenalty([{ book: 120 }, {}, {}, {}, {}, {}, {}]).mind).toBe(0);
    expect(weekPenalty([{ book: 30 }, { book: 30 }, { book: 30 }, { book: 30 }]).mind).toBe(0);
    expect(weekPenalty([{ book: 90 }]).mind).toBe(-5);
    expect(weekPenalty([{ book: 89 }]).mind).toBe(-10);
    expect(weekPenalty([]).mind).toBe(-20);
  });
});

describe("daily targets", () => {
  const target = (id: string) => DAILY_TARGETS.find((t) => t.id === id)!;

  it("meets nutrition with 2 of 3 good meals, and ok does not count", () => {
    expect(dailyTargetStatus({ breakfast: "good", lunch: "good", dinner: "bad" }, target("nutrition"))).toMatchObject({ done: 2, met: true });
    expect(dailyTargetStatus({ breakfast: "good", lunch: "ok", dinner: "ok" }, target("nutrition"))).toMatchObject({ done: 1, met: false });
  });

  it("needs 4 of 5 supplements and 2 of 3 self-care", () => {
    expect(dailyTargetStatus({ omega3: true, d3: true, creatine: true, magnesium: true, melatonin: false }, target("supplements")).met).toBe(true);
    expect(dailyTargetStatus({ omega3: true, d3: true, creatine: true }, target("supplements")).met).toBe(false);
    expect(dailyTargetStatus({ tooth_morning: true, face_evening: true }, target("selfcare")).met).toBe(true);
  });

  it("meets sleep before 02:00 only", () => {
    expect(dailyTargetStatus({ bedtime: "01:59" }, target("sleep")).met).toBe(true);
    expect(dailyTargetStatus({ bedtime: "02:00" }, target("sleep")).met).toBe(false);
    expect(dailyTargetStatus({ bedtime: LATE }, target("sleep")).met).toBe(false);
  });

  it("counts days met this week, judging only days with something logged", () => {
    const log = new Map<string, DayLog>([
      [LAUNCH, { breakfast: "good", lunch: "good" }],
      [addDays(LAUNCH, 1), { breakfast: "bad" }],
      [addDays(LAUNCH, 2), { gym: 3 }],
    ]);
    const nutrition = weekDailyTargets(log, LAUNCH).find((w) => w.id === "nutrition");
    expect(nutrition).toEqual({ id: "nutrition", label: "2 of 3 meals good", xp: 5, met: 1, judged: 2 });
  });
});

describe("weekProgress", () => {
  it("counts sessions and minutes for the given week only", () => {
    const log = new Map<string, DayLog>([
      [addDays(LAUNCH, -1), { gym: 5, book: 60 }],
      [LAUNCH, { gym: 3, book: 30, friend_call: false }],
      [addDays(LAUNCH, 2), { book: 15, friend_call: true }],
    ]);
    const p = Object.fromEntries(weekProgress(log, LAUNCH).map((x) => [x.habitId, x]));
    expect(p.gym).toEqual({ habitId: "gym", done: 1, target: 2, unit: "times" });
    expect(p.book).toEqual({ habitId: "book", done: 45, target: 120, unit: "min" });
    expect(p.friend_call?.done).toBe(1);
    expect(p.cat_water?.done).toBe(0);
  });
});

describe("replay", () => {
  it("earns nothing before launch", () => {
    const log = new Map([["2026-12-01", { breakfast: "good" as const }]]);
    expect(replay(log, { launchDate: LAUNCH, today: "2027-01-05" }).overall.xp).toBe(0);
    expect(replay(log, { launchDate: LAUNCH, today: "2026-12-31" }).series).toEqual([]);
  });

  it("judges a week only once its Sunday has passed", () => {
    const log = new Map<string, DayLog>();
    expect(replay(log, { launchDate: LAUNCH, today: SUNDAY }).skills.social.xp).toBe(0);
    const log2 = new Map<string, DayLog>([[LAUNCH, { friend_call: true }]]);
    expect(replay(log2, { launchDate: LAUNCH, today: SUNDAY }).skills.social.xp).toBe(5);
    // Monday after: 1 of 4 calls costs 3 * -5, clamped at 0.
    expect(replay(log2, { launchDate: LAUNCH, today: addDays(SUNDAY, 1) }).skills.social.xp).toBe(0);
  });

  it("never lets a skill go below 0, so later XP counts from 0", () => {
    const log = new Map<string, DayLog>([
      [LAUNCH, { breakfast: "bad" }],
      [addDays(LAUNCH, 1), { breakfast: "good" }],
    ]);
    const r = replay(log, { launchDate: LAUNCH, today: addDays(LAUNCH, 1) });
    expect(r.series[0]?.xp.nutrition).toBe(0);
    expect(r.skills.nutrition.xp).toBe(5);
  });

  it("keeps the peak level when XP drops, and an old edit changes everything after it", () => {
    const log = targetsMet();
    log.set(addDays(LAUNCH, 4), { padel: { class: 2, game: 10, tournament: 0 } }); // +120 athlete -> 180
    const week2 = addDays(LAUNCH, 7);
    const today = addDays(week2, 7); // the Monday after week 2, which had no gym
    const r = replay(log, { launchDate: LAUNCH, today });
    expect(r.skills.athlete.xp).toBe(180 - 60);
    expect(r.skills.athlete.level).toBe(2);
    expect(r.skills.athlete.peakLevel).toBe(2);

    log.set(addDays(LAUNCH, 5), { padel: { class: 0, game: 10, tournament: 0 } }); // +100 -> 280, level 3
    const r2 = replay(log, { launchDate: LAUNCH, today });
    expect(r2.skills.athlete.xp).toBe(220);
    expect(r2.skills.athlete.level).toBe(2);
    expect(r2.skills.athlete.peakLevel).toBe(3);
  });

  it("adds skills into the overall level", () => {
    const log = new Map<string, DayLog>([[LAUNCH, { breakfast: "good", gym: 5, friend_call: true }]]);
    const r = replay(log, { launchDate: LAUNCH, today: LAUNCH });
    expect(r.overall.xp).toBe(5 + 30 + 5);
  });
});
