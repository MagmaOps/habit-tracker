// Usage: npm run import -- <file.csv> [--write]
// Parses the Google Sheet export and checks it against the spec's totals.
// Without --write nothing is stored. With --write, and only if every check passes, the sheet's
// date range (capped at the day before LAUNCH_DATE) is replaced in the database in DATA_DIR.
// Sheet values on or after LAUNCH_DATE are skipped, so days logged in the app are never touched.
import fs from "node:fs";
import path from "node:path";
import { addDays } from "../core/dates.js";
import { HABITS_BY_ID } from "../core/habits.js";
import { loadConfig } from "../server/config.js";
import { openDb, replaceRange } from "../server/db/index.js";
import { runChecks } from "./checks.js";
import { parseCsv } from "./csv.js";
import { parsePadel, parseSheet } from "./sheet.js";

const args = process.argv.slice(2);
const write = args.includes("--write");
const file = args.find((a) => !a.startsWith("--"));
if (!file) {
  console.error("Usage: npm run import -- <file.csv> [--write]");
  process.exit(2);
}

const rows = parseCsv(fs.readFileSync(file, "utf8"));
const sheet = parseSheet(rows);
const filled = new Set(sheet.entries.map((e) => e.date));

console.log(`Dates: ${sheet.dates[0]} to ${sheet.dates.at(-1)} (${sheet.dates.length} columns, ${filled.size} with data)`);
console.log(`Entries: ${sheet.entries.length}, notes: ${sheet.notes.length}`);

console.log("\nPer habit:");
const perHabit = new Map<string, number>();
for (const e of sheet.entries) perHabit.set(e.habitId, (perHabit.get(e.habitId) ?? 0) + 1);
for (const [id, n] of perHabit) {
  const h = HABITS_BY_ID.get(id)!;
  console.log(`  ${h.name.padEnd(24)} ${String(n).padStart(4)}${h.archived ? "  (archived)" : ""}`);
}

const padelRow = rows.find((r) => r[0]?.trim() === "Padel") ?? [];
const padelTexts = new Set(padelRow.slice(1).map((c) => c.trim()).filter((s) => s && s !== "none"));
console.log("\nPadel texts:");
for (const s of padelTexts) console.log(`  ${JSON.stringify(s).padEnd(26)} -> ${JSON.stringify(parsePadel(s))}`);

if (sheet.unknownRows.length) console.log(`\nRows skipped (not a known habit): ${sheet.unknownRows.join(", ")}`);

if (sheet.problems.length) {
  console.log(`\nProblems (${sheet.problems.length}):`);
  for (const p of sheet.problems) console.log(`  row ${p.row} col ${p.col} ${p.label}: ${JSON.stringify(p.cell)} - ${p.error}`);
}

console.log("\nChecks:");
const checks = runChecks(sheet.entries);
for (const c of checks) {
  console.log(`  ${c.ok ? "PASS" : "FAIL"}  ${c.name.padEnd(22)} expected ${c.expected}${c.ok ? "" : `, got ${c.actual}`}`);
}

const ok = checks.every((c) => c.ok) && sheet.problems.length === 0;
if (!ok) {
  console.log("\nImport has failures. Nothing was written.");
  process.exit(1);
}
if (!write) {
  console.log("\nAll checks pass. Dry run, nothing was written. Add --write to import.");
  process.exit(0);
}

const config = loadConfig();
const lastBeforeLaunch = addDays(config.launchDate, -1);
const range = {
  from: sheet.dates[0]!,
  to: sheet.dates.at(-1)! < lastBeforeLaunch ? sheet.dates.at(-1)! : lastBeforeLaunch,
};
// From launch day on, the app is where days are logged, so the sheet never overwrites them.
const entries = sheet.entries.filter((e) => e.date <= range.to);
const notes = sheet.notes.filter((n) => n.date <= range.to);
const skipped = sheet.entries.length - entries.length + sheet.notes.length - notes.length;
if (skipped) console.log(`\nSkipped ${skipped} entries or notes on or after LAUNCH_DATE ${config.launchDate}; those days belong to the app.`);

fs.mkdirSync(config.dataDir, { recursive: true });
const dbFile = path.join(config.dataDir, "habits.db");
const db = openDb(dbFile);
const removed = replaceRange(db, range, { entries, notes });
db.close();
console.log(`\nWrote ${entries.length} entries and ${notes.length} notes for ${range.from} to ${range.to}`);
console.log(`into ${dbFile} (replaced ${removed.removedEntries} entries and ${removed.removedNotes} notes already there).`);
