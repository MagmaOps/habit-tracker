import { describe, expect, it } from "vitest";
import { HABITS_BY_ID } from "./habits.js";
import { monthly, nextDayEffect, nights, padelMonthly, periodStat, weeklyReview } from "./stats.js";
import type { DayLog } from "./xp.js";

const habit = (id: string) => HABITS_BY_ID.get(id)!;

describe("periodStat", () => {
  it("rates meals with ok as half, and ignores blank days", () => {
    expect(periodStat(habit("breakfast"), [{ breakfast: "good" }, { breakfast: "ok" }, { breakfast: "bad" }, {}, undefined])).toEqual({
      value: 0.5,
      logged: 3,
    });
  });

  it("counts gym sessions and padel activities, sums minutes", () => {
    expect(periodStat(habit("gym"), [{ gym: 3 }, { gym: 5 }, { gym: 0 }, {}]).value).toBe(2);
    expect(periodStat(habit("padel"), [{ padel: { class: 1, game: 2, tournament: 0 } }, { padel: { class: 0, game: 0, tournament: 1 } }]).value).toBe(4);
    expect(periodStat(habit("book"), [{ book: 20 }, { book: 25 }]).value).toBe(45);
  });

  it("rates bed time as the share of nights before 01:00", () => {
    expect(periodStat(habit("bedtime"), [{ bedtime: "23:30" }, { bedtime: "00:30" }, { bedtime: "01:30" }, { bedtime: "late" }]).value).toBe(0.5);
  });

  it("returns null when nothing is logged", () => {
    expect(periodStat(habit("gym"), [{}, undefined])).toEqual({ value: null, logged: 0 });
  });
});

describe("monthly", () => {
  const log = new Map<string, DayLog>([
    ["2026-11-30", { friend_call: true, padel: { class: 1, game: 0, tournament: 0 } }],
    ["2027-01-02", { friend_call: false, padel: { class: 0, game: 2, tournament: 1 } }],
  ]);

  it("covers every month between the first and last entry, across a year end", () => {
    expect(monthly(log, habit("friend_call"))).toEqual([
      { month: "2026-11", value: 1, logged: 1 },
      { month: "2026-12", value: null, logged: 0 },
      { month: "2027-01", value: 0, logged: 1 },
    ]);
  });

  it("splits padel by type", () => {
    expect(padelMonthly(log)).toEqual([
      { month: "2026-11", class: 1, game: 0, tournament: 0 },
      { month: "2026-12", class: 0, game: 0, tournament: 0 },
      { month: "2027-01", class: 0, game: 2, tournament: 1 },
    ]);
  });
});

describe("bed time", () => {
  // Bed time sits on the day you woke up, so each night's "day after" is the same date.
  const log = new Map<string, DayLog>([
    ["2026-10-02", { bedtime: "02:30", breakfast: "bad", gym: 2, tooth_morning: false }],
    ["2026-10-01", { bedtime: "23:00", breakfast: "good", tooth_morning: true }],
    ["2026-10-04", { bedtime: "late" }],
  ]);

  it("lists nights in order with minutes after noon", () => {
    expect(nights(log).map((n) => [n.date, n.minutes, n.band, n.colour])).toEqual([
      ["2026-10-01", 660, "Before 00:00", "green"],
      ["2026-10-02", 870, "02:00 or later", "red"],
      ["2026-10-04", null, "Late (no time)", "red"],
    ]);
  });

  it("describes the day after each kind of night", () => {
    const rows = Object.fromEntries(nextDayEffect(log).map((r) => [r.band, r]));
    expect(rows["Before 00:00"]).toEqual({ band: "Before 00:00", colour: "green", nights: 1, meals: 1, selfCare: 1, gym: 0 });
    expect(rows["02:00 or later"]).toEqual({ band: "02:00 or later", colour: "red", nights: 1, meals: 0, selfCare: 0, gym: 1 });
    expect(rows["Late (no time)"]).toEqual({ band: "Late (no time)", colour: "red", nights: 1, meals: null, selfCare: null, gym: 0 });
    expect(rows["01:00–01:59"]?.nights).toBe(0);
  });
});

describe("weeklyReview", () => {
  const MON = "2027-01-11";
  const PREV = "2027-01-04";

  it("ranks what improved and slipped, and names the biggest slip as focus", () => {
    const log = new Map<string, DayLog>([
      [PREV, { breakfast: "good", gym: 3, friend_call: true }],
      ["2027-01-05", { breakfast: "good", gym: 4 }],
      [MON, { breakfast: "bad", friend_call: true }],
      ["2027-01-12", { breakfast: "bad", book: 60, friend_call: true }],
    ]);
    const r = weeklyReview(log, MON);
    expect(r.slipped.map((c) => c.habitId)).toEqual(["breakfast", "gym"]);
    expect(r.improved.map((c) => c.habitId)).toEqual(["book", "friend_call"]);
    expect(r.focus).toEqual({ habitId: "breakfast", reason: "slipped the most" });
  });

  it("does not compare a week with nothing logged", () => {
    const log = new Map<string, DayLog>([[PREV, { gym: 3, friend_call: true }]]);
    expect(weeklyReview(log, MON)).toEqual({ week: MON, comparable: false, improved: [], slipped: [], focus: null });
  });

  it("falls back to the weekly target furthest behind when nothing slipped", () => {
    const log = new Map<string, DayLog>([
      [PREV, { breakfast: "good" }],
      [MON, { breakfast: "good", gym: 3, book: 120, friend_call: true, cat_water: true, cat_walking: true }],
    ]);
    const r = weeklyReview(log, MON);
    expect(r.slipped).toEqual([]);
    expect(r.focus?.habitId).toBe("friend_call"); // 1 of 4 is the biggest gap
  });
});
