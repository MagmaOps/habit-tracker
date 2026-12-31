import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "./app.js";
import { loadConfig } from "./config.js";
import { type Db, openDb } from "./db/index.js";

let db: Db;
let app: ReturnType<typeof createApp>;
beforeEach(async () => {
  db = await openDb(":memory:");
  app = createApp(db, loadConfig({ LAUNCH_DATE: "2027-01-04" }));
});
afterEach(() => db.close());

const put = (url: string, body: unknown) =>
  app.request(url, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

describe("api", () => {
  it("reports health", async () => {
    expect(await (await app.request("/healthz")).json()).toEqual({ status: "ok" });
  });

  it("writes, reads back and clears an entry", async () => {
    expect((await put("/api/entries/2027-01-04/gym", { value: 4 })).status).toBe(200);
    expect((await put("/api/entries/2027-01-04/bedtime", { value: "late" })).status).toBe(200);
    const res = await app.request("/api/log?from=2027-01-01&to=2027-01-31");
    expect(await res.json()).toEqual({ entries: { "2027-01-04": { gym: 4, bedtime: "late" } }, notes: {} });

    await put("/api/entries/2027-01-04/gym", { value: null });
    const after = (await (await app.request("/api/log?from=2027-01-01&to=2027-01-31")).json()) as {
      entries: Record<string, unknown>;
    };
    expect(after.entries).toEqual({ "2027-01-04": { bedtime: "late" } });
  });

  it("rejects bad values, unknown and archived habits", async () => {
    expect((await put("/api/entries/2027-01-04/gym", { value: 9 })).status).toBe(400);
    expect((await put("/api/entries/2027-01-04/breakfast", { value: "great" })).status).toBe(400);
    expect((await put("/api/entries/2027-01-04/nope", { value: true })).status).toBe(404);
    expect((await put("/api/entries/2027-01-04/cardio", { value: true })).status).toBe(400);
    expect((await put("/api/entries/bad-date/gym", { value: 3 })).status).toBe(400);
    expect((await put("/api/entries/2027-01-04/gym", {})).status).toBe(400);
    expect((await app.request("/api/log?from=2027-02-01&to=2027-01-01")).status).toBe(400);
  });

  it("saves notes", async () => {
    await put("/api/notes/2027-01-04", { text: "Trip" });
    const res = (await (await app.request("/api/log?from=2027-01-04&to=2027-01-04")).json()) as { notes: unknown };
    expect(res.notes).toEqual({ "2027-01-04": "Trip" });
  });

  it("rebuilds skill state from the log", async () => {
    await put("/api/entries/2027-01-04/gym", { value: 4 });
    await put("/api/entries/2027-01-05/breakfast", { value: "good" });
    const state = (await (await app.request("/api/state?today=2027-01-05")).json()) as {
      skills: Record<string, { xp: number; level: number }>;
      overall: { xp: number };
      week: { habitId: string; done: number }[];
    };
    expect(state.skills.athlete?.xp).toBe(30);
    expect(state.skills.nutrition?.xp).toBe(5);
    expect(state.overall.xp).toBe(35);
    expect(state.week.find((w) => w.habitId === "gym")?.done).toBe(1);
    expect((state as unknown as { daily: { id: string; met: number; judged: number }[] }).daily.find((d) => d.id === "nutrition")).toMatchObject({
      met: 0,
      judged: 1,
    });
    expect((state as unknown as { monthlyXp: unknown }).monthlyXp).toEqual([
      { month: "2027-01", xp: { nutrition: 5, athlete: 30, selfcare: 0, supplements: 0, cats: 0, mind: 0, social: 0, sleep: 0 } },
    ]);
    const feb = (await (await app.request("/api/state?today=2027-02-02")).json()) as { monthlyXp: { month: string }[] };
    expect(feb.monthlyXp.map((m) => m.month)).toEqual(["2027-01", "2027-02"]);
    expect((await app.request("/api/state")).status).toBe(400);
  });

  it("serves habit metadata", async () => {
    const meta = (await (await app.request("/api/meta")).json()) as { habits: unknown[]; launchDate: string };
    expect(meta.habits.length).toBeGreaterThan(20);
    expect(meta.launchDate).toBe("2027-01-04");
  });
});
