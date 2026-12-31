import { Hono } from "hono";
import { type IsoDate, mondayOf } from "../core/dates.js";
import { HABITS, HABITS_BY_ID, SKILL_NAMES, SKILLS } from "../core/habits.js";
import { validateValue } from "../core/values.js";
import { replay, weekDailyTargets, weekProgress } from "../core/xp.js";
import { RULES } from "../core/xp.config.js";
import type { Config } from "./config.js";
import { type Db, readLog, readNotes, writeEntry, writeNote } from "./db/index.js";

const isDate = (s: string | undefined): s is IsoDate =>
  !!s && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));

export function createApp(db: Db, config: Config) {
  const app = new Hono();

  app.get("/healthz", async (c) => {
    try {
      await db.ping();
      return c.json({ status: "ok" });
    } catch (err) {
      return c.json({ status: "error", error: String(err) }, 503);
    }
  });

  const api = new Hono();

  api.get("/meta", (c) =>
    c.json({ habits: HABITS, skills: SKILL_NAMES, rules: RULES, launchDate: config.launchDate }),
  );

  api.get("/log", async (c) => {
    const from = c.req.query("from");
    const to = c.req.query("to");
    if (!isDate(from) || !isDate(to) || from > to) return c.json({ error: "from and to must be dates, from <= to" }, 400);
    const [log, notes] = await Promise.all([readLog(db, { from, to }), readNotes(db, { from, to })]);
    return c.json({ entries: Object.fromEntries(log), notes });
  });

  /** Skills and levels rebuilt from the whole log, plus this week's progress on weekly targets. */
  api.get("/state", async (c) => {
    const today = c.req.query("today");
    if (!isDate(today)) return c.json({ error: "today must be a date" }, 400);
    const log = await readLog(db);
    const { skills, overall, series } = replay(log, { launchDate: config.launchDate, today });
    // Net XP gained per skill per month, from the end-of-day totals.
    const monthlyXp: { month: string; xp: Record<string, number> }[] = [];
    let prev: Record<string, number> = Object.fromEntries(SKILLS.map((s) => [s, 0]));
    for (const [i, day] of series.entries()) {
      const next = series[i + 1];
      if (next && next.date.slice(0, 7) === day.date.slice(0, 7)) continue;
      monthlyXp.push({ month: day.date.slice(0, 7), xp: Object.fromEntries(SKILLS.map((s) => [s, day.xp[s] - (prev[s] ?? 0)])) });
      prev = day.xp;
    }
    return c.json({
      launchDate: config.launchDate,
      today,
      skills,
      overall,
      week: weekProgress(log, mondayOf(today)),
      daily: weekDailyTargets(log, mondayOf(today)),
      monthlyXp,
    });
  });

  api.put("/entries/:date/:habitId", async (c) => {
    const { date, habitId } = c.req.param();
    const habit = HABITS_BY_ID.get(habitId);
    if (!isDate(date)) return c.json({ error: "bad date" }, 400);
    if (!habit) return c.json({ error: `unknown habit ${habitId}` }, 404);
    if (habit.archived) return c.json({ error: `${habit.name} is archived` }, 400);
    const body = await c.req.json<{ value: unknown }>().catch(() => null);
    if (!body || !("value" in body)) return c.json({ error: 'body must be {"value": ...}' }, 400);
    if (body.value === null) {
      await writeEntry(db, date, habitId, null);
      return c.json({ value: null });
    }
    const checked = validateValue(habit.kind, body.value);
    if (!checked.ok) return c.json({ error: checked.error }, 400);
    await writeEntry(db, date, habitId, checked.value);
    return c.json({ value: checked.value });
  });

  api.put("/notes/:date", async (c) => {
    const date = c.req.param("date");
    if (!isDate(date)) return c.json({ error: "bad date" }, 400);
    const body = await c.req.json<{ text: unknown }>().catch(() => null);
    if (typeof body?.text !== "string") return c.json({ error: 'body must be {"text": "..."}' }, 400);
    await writeNote(db, date, body.text);
    return c.json({ text: body.text.trim() ? body.text : "" });
  });

  app.route("/api", api);
  return app;
}
