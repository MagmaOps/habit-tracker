import { bedtimeBand } from "../core/xp.js";
import type { ImportEntry } from "./sheet.js";

export interface CheckResult {
  name: string;
  expected: string;
  actual: string;
  ok: boolean;
}

const values = (entries: ImportEntry[], habitId: string) =>
  entries.filter((e) => e.habitId === habitId).map((e) => e.value);
const count = (vs: unknown[], v: unknown) => vs.filter((x) => x === v).length;
const sum = (vs: unknown[]) => vs.reduce<number>((a, x) => a + (typeof x === "number" ? x : 0), 0);

/** The totals from the spec that the import must reproduce. */
export function runChecks(entries: ImportEntry[]): CheckResult[] {
  const check = (name: string, expected: string, actual: string) => ({ name, expected, actual, ok: expected === actual });
  const meals = (id: string) => {
    const vs = values(entries, id);
    return `Good ${count(vs, "good")}, ok ${count(vs, "ok")}, Bad ${count(vs, "bad")}`;
  };
  const yesNo = (id: string) => {
    const vs = values(entries, id);
    return `Yes ${count(vs, true)}, No ${count(vs, false)}`;
  };
  const beds = values(entries, "bedtime") as string[];

  return [
    check("Breakfast", "Good 141, ok 2, Bad 6", meals("breakfast")),
    check("Lunch", "Good 74, ok 24, Bad 51", meals("lunch")),
    check("Gym days with a score", "37", String(values(entries, "gym").filter((v) => typeof v === "number" && v > 0).length)),
    check("Cat cleaning", "Yes 143, No 4", yesNo("cat_cleaning")),
    check("Friend call", "Yes 88, No 59", yesNo("friend_call")),
    check("Book reading", "1044 min", `${sum(values(entries, "book"))} min`),
    check("DevOps Learning", "1209 min", `${sum(values(entries, "devops"))} min`),
    check(
      "Bed time",
      "88 nights, 16 before midnight",
      `${beds.length} nights, ${beds.filter((t) => {
        const band = bedtimeBand(t);
        return "before" in band && band.before === "00:00";
      }).length} before midnight`,
    ),
  ];
}
