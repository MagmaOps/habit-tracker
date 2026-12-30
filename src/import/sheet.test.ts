import { describe, expect, it } from "vitest";
import { parseCsv } from "./csv.js";
import { parseDuration, parsePadel, parseSheet, parseSheetDate } from "./sheet.js";

describe("parseCsv", () => {
  it("handles quotes, doubled quotes and newlines inside quotes", () => {
    expect(parseCsv('a,"b,c","say ""hi""\nthere"\r\nd,,e')).toEqual([
      ["a", "b,c", 'say "hi"\nthere'],
      ["d", "", "e"],
    ]);
  });
});

describe("cell parsers", () => {
  it("parses dates and durations", () => {
    expect(parseSheetDate("20/7/26")).toBe("2026-07-20");
    expect(parseSheetDate("1/12/26")).toBe("2026-12-01");
    expect(parseSheetDate("Mon")).toBeNull();
    expect(parseDuration("0h 26m")).toBe(26);
    expect(parseDuration("1h 05m")).toBe(65);
  });

  it.each([
    ["Session", { class: 1, game: 0, tournament: 0 }],
    ["Session x2", { class: 2, game: 0, tournament: 0 }],
    ["Game x4", { class: 0, game: 4, tournament: 0 }],
    ["Game + Session", { class: 1, game: 1, tournament: 0 }],
    ["Ses x2 Game x1", { class: 2, game: 1, tournament: 0 }],
    ["Class x1 Game x2", { class: 1, game: 2, tournament: 0 }],
    ["Tournament x2 + Game", { class: 0, game: 1, tournament: 2 }],
    ["Tournament + game", { class: 0, game: 1, tournament: 1 }],
    ["Victory", { class: 0, game: 1, tournament: 0 }],
    ["Defeat", { class: 0, game: 1, tournament: 0 }],
  ])("padel %s", (text, expected) => {
    expect(parsePadel(text)).toEqual(expected);
  });

  it("rejects padel text it does not understand", () => {
    expect(parsePadel("Tennis")).toBeNull();
    expect(parsePadel("Game and beer")).toBeNull();
  });
});

describe("parseSheet", () => {
  const rows = parseCsv(
    [
      "DEALS,20/7/26,21/7/26,22/7/26",
      ",Mon,Tue,Wed",
      "Breakfast,Good,ok,",
      "Gym,4,none,",
      "Padel,Session x2,none,Victory",
      "Bed time,0:45,23:20,",
      "GT,1.5,0,",
      "Cat water refil,Yes,No,",
      "DevOps Learning,0h 50m,,",
      "Mystery,1,2,3",
      ',,,',
      'Comment,"Trip to Mallorca",,',
    ].join("\n"),
  );
  const s = parseSheet(rows);
  const at = (date: string, habitId: string) => s.entries.find((e) => e.date === date && e.habitId === habitId)?.value;

  it("maps cells to entries on their column's date", () => {
    expect(s.dates).toEqual(["2026-07-20", "2026-07-21", "2026-07-22"]);
    expect(at("2026-07-20", "breakfast")).toBe("good");
    expect(at("2026-07-21", "breakfast")).toBe("ok");
    expect(at("2026-07-22", "breakfast")).toBeUndefined();
    expect(at("2026-07-20", "gym")).toBe(4);
    expect(at("2026-07-21", "gym")).toBe(0); // "none" is an explicit No
    expect(at("2026-07-22", "padel")).toEqual({ class: 0, game: 1, tournament: 0 });
    expect(at("2026-07-21", "padel")).toEqual({ class: 0, game: 0, tournament: 0 });
    expect(at("2026-07-20", "bedtime")).toBeUndefined();
    expect(at("2026-07-21", "bedtime")).toBe("00:45"); // the sheet's evening date + 1: the day you woke up
    expect(at("2026-07-22", "bedtime")).toBe("23:20");
    expect(at("2026-07-20", "gt")).toBe(1.5);
    expect(at("2026-07-21", "gt")).toBe(0);
    expect(at("2026-07-21", "cat_water")).toBe(false);
    expect(at("2026-07-20", "devops")).toBe(50);
  });

  it("keeps comments as notes and reports unknown rows", () => {
    expect(s.notes).toEqual([{ date: "2026-07-20", text: "Trip to Mallorca" }]);
    expect(s.unknownRows).toEqual(["Mystery"]);
    expect(s.problems).toEqual([]);
  });

  it("reports cells it cannot read instead of guessing", () => {
    const bad = parseSheet(parseCsv("DEALS,20/7/26\nBreakfast,Great\nGym,7\nBed time,late-ish"));
    expect(bad.problems.map((p) => `${p.label}: ${p.error}`)).toEqual([
      "Breakfast: meal must be good, ok or bad",
      "Gym: gym must be 0 (no gym) or a score 1-5",
      'Bed time: expected a time like "0:45"',
    ]);
    expect(bad.entries).toEqual([]);
  });
});
