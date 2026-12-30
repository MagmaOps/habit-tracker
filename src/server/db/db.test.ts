import { afterEach, describe, expect, it } from "vitest";
import { type Db, openDb, readLog, readNotes, replaceRange, writeEntry, writeNote } from "./index.js";

let db: Db;
afterEach(() => db?.close());

describe("db", () => {
  it("stores, overwrites and clears entries of every shape", () => {
    db = openDb(":memory:");
    writeEntry(db, "2027-01-04", "breakfast", "good");
    writeEntry(db, "2027-01-04", "padel", { class: 1, game: 2, tournament: 0 });
    writeEntry(db, "2027-01-04", "tooth_morning", false);
    writeEntry(db, "2027-01-05", "gym", 4);
    writeEntry(db, "2027-01-05", "gym", 5);
    expect(readLog(db).get("2027-01-04")).toEqual({
      breakfast: "good",
      padel: { class: 1, game: 2, tournament: 0 },
      tooth_morning: false,
    });
    expect(readLog(db).get("2027-01-05")).toEqual({ gym: 5 });

    writeEntry(db, "2027-01-05", "gym", null);
    expect(readLog(db).has("2027-01-05")).toBe(false);
    expect([...readLog(db, { from: "2027-01-05", to: "2027-01-31" }).keys()]).toEqual([]);
  });

  it("replaces a date range atomically and leaves other dates alone", () => {
    db = openDb(":memory:");
    writeEntry(db, "2026-07-20", "breakfast", "bad");
    writeEntry(db, "2026-07-21", "gym", 3);
    writeEntry(db, "2027-01-04", "breakfast", "good");
    writeNote(db, "2026-07-20", "old note");

    const range = { from: "2026-07-20", to: "2026-07-31" };
    const rows = { entries: [{ date: "2026-07-20", habitId: "breakfast", value: "good" as const }], notes: [] };
    expect(replaceRange(db, range, rows)).toEqual({ removedEntries: 2, removedNotes: 1 });
    expect(replaceRange(db, range, rows)).toEqual({ removedEntries: 1, removedNotes: 0 });

    const log = readLog(db);
    expect([...log.keys()].sort()).toEqual(["2026-07-20", "2027-01-04"]);
    expect(log.get("2026-07-20")).toEqual({ breakfast: "good" });
    expect(readNotes(db, range)).toEqual({});
  });

  it("rolls back the whole range if one insert fails", () => {
    db = openDb(":memory:");
    writeEntry(db, "2026-07-20", "breakfast", "bad");
    const dup = { date: "2026-07-21", habitId: "gym", value: 3 };
    expect(() => replaceRange(db, { from: "2026-07-20", to: "2026-07-31" }, { entries: [dup, dup], notes: [] })).toThrow();
    expect(readLog(db).get("2026-07-20")).toEqual({ breakfast: "bad" });
  });

  it("stores notes and deletes blank ones", () => {
    db = openDb(":memory:");
    writeNote(db, "2027-01-04", "Trip to Mallorca");
    expect(readNotes(db, { from: "2027-01-01", to: "2027-01-31" })).toEqual({ "2027-01-04": "Trip to Mallorca" });
    writeNote(db, "2027-01-04", "  ");
    expect(readNotes(db, { from: "2027-01-01", to: "2027-01-31" })).toEqual({});
  });
});
