import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { dump, load, parseDump } from "./dump.js";
import { type Db, openDb, readLog, readNotes, replaceRange, writeEntry, writeNote } from "./index.js";

let db: Db;
beforeEach(async () => {
  db = await openDb(":memory:");
});
afterEach(() => db.close());

describe("db", () => {
  it("stores, overwrites and clears entries of every shape", async () => {
    await writeEntry(db, "2027-01-04", "breakfast", "good");
    await writeEntry(db, "2027-01-04", "padel", { class: 1, game: 2, tournament: 0 });
    await writeEntry(db, "2027-01-04", "tooth_morning", false);
    await writeEntry(db, "2027-01-04", "bedtime", "late");
    await writeEntry(db, "2027-01-05", "gym", 4);
    await writeEntry(db, "2027-01-05", "gym", 5);
    expect((await readLog(db)).get("2027-01-04")).toEqual({
      breakfast: "good",
      padel: { class: 1, game: 2, tournament: 0 },
      tooth_morning: false,
      bedtime: "late",
    });
    expect((await readLog(db)).get("2027-01-05")).toEqual({ gym: 5 });

    await writeEntry(db, "2027-01-05", "gym", null);
    expect((await readLog(db)).has("2027-01-05")).toBe(false);
    expect([...(await readLog(db, { from: "2027-01-05", to: "2027-01-31" })).keys()]).toEqual([]);
  });

  it("replaces a date range atomically and leaves other dates alone", async () => {
    await writeEntry(db, "2026-07-20", "breakfast", "bad");
    await writeEntry(db, "2026-07-21", "gym", 3);
    await writeEntry(db, "2027-01-04", "breakfast", "good");
    await writeNote(db, "2026-07-20", "old note");

    const range = { from: "2026-07-20", to: "2026-07-31" };
    const rows = { entries: [{ date: "2026-07-20", habitId: "breakfast", value: "good" as const }], notes: [] };
    expect(await replaceRange(db, range, rows)).toEqual({ removedEntries: 2, removedNotes: 1 });
    expect(await replaceRange(db, range, rows)).toEqual({ removedEntries: 1, removedNotes: 0 });

    const log = await readLog(db);
    expect([...log.keys()].sort()).toEqual(["2026-07-20", "2027-01-04"]);
    expect(log.get("2026-07-20")).toEqual({ breakfast: "good" });
    expect(await readNotes(db, range)).toEqual({});
  });

  it("rolls back the whole range if one insert fails", async () => {
    await writeEntry(db, "2026-07-20", "breakfast", "bad");
    const dup = { date: "2026-07-21", habitId: "gym", value: 3 };
    await expect(replaceRange(db, { from: "2026-07-20", to: "2026-07-31" }, { entries: [dup, dup], notes: [] })).rejects.toThrow();
    expect((await readLog(db)).get("2026-07-20")).toEqual({ breakfast: "bad" });
  });

  it("stores notes and deletes blank ones", async () => {
    await writeNote(db, "2027-01-04", "Trip to Mallorca");
    expect(await readNotes(db, { from: "2027-01-01", to: "2027-01-31" })).toEqual({ "2027-01-04": "Trip to Mallorca" });
    await writeNote(db, "2027-01-04", "  ");
    expect(await readNotes(db, { from: "2027-01-01", to: "2027-01-31" })).toEqual({});
  });
});

describe("dump and load", () => {
  it("round-trips everything, keeping updatedAt", async () => {
    await writeEntry(db, "2026-12-28", "padel", { class: 0, game: 1, tournament: 0 });
    await writeEntry(db, "2026-12-29", "book", 25);
    await writeNote(db, "2026-12-28", "First day");
    const d = parseDump(JSON.stringify(await dump(db)));

    const other = await openDb(":memory:");
    expect(await load(other, d)).toEqual({ removedEntries: 0, removedNotes: 0 });
    expect(await dump(other, new Date(d.exportedAt))).toEqual(d);
    await other.close();
  });

  it("refuses to load over data unless told to replace it", async () => {
    await writeEntry(db, "2026-12-28", "gym", 3);
    const d = parseDump(JSON.stringify({ format: "habit-tracker/1", exportedAt: "x", entries: [], notes: [] }));
    await expect(load(db, d)).rejects.toThrow(/--replace/);
    expect(await load(db, d, { replace: true })).toEqual({ removedEntries: 1, removedNotes: 0 });
  });

  it("rejects a file with an invalid value before writing anything", () => {
    const bad = { format: "habit-tracker/1", exportedAt: "x", entries: [{ date: "2026-12-28", habitId: "gym", value: 9 }], notes: [] };
    expect(() => parseDump(JSON.stringify(bad))).toThrow(/gym/);
    expect(() => parseDump('{"format":"other"}')).toThrow(/habit-tracker\/1/);
  });
});
