import { useEffect, useMemo, useState } from "react";
import { addDays, type IsoDate, mondayOf } from "../core/dates.js";
import { SKILLS, type SkillId } from "../core/habits.js";
import { type Measure, measureOf, monthly, nextDayEffect, nights, padelMonthly, weeklyReview, type Change } from "../core/stats.js";
import type { DayLog } from "../core/xp.js";
import { RULES } from "../core/xp.config.js";
import { api, type Meta } from "./api.js";
import { cellView, dayLabel, type Tone } from "./cells.js";
import { axisStyle, Chart, INK, SERIES, tooltipStyle } from "./Chart.js";
import type { SkillsState } from "./SkillsPanel.js";
import { COLOURS } from "./SkillsPanel.js";

/** Same colours as the table cells, so a heatmap reads like the sheet. */
const TONE_COLOURS: Record<Tone, string> = {
  good: "#1e7b45",
  ok: "#b9e2c4",
  bad: "#fff1b8",
  class: "#3d7fe0",
  tournament: "#8a5bd1",
  orange: "#f5a04a",
  red: "#d9443f",
  plain: "#c9c9c3",
};
const TONES = Object.keys(TONE_COLOURS) as Tone[];

/** Bed time dots: darker steps of the cell colours so light green stays visible on white. */
const DOT: Record<string, string> = {
  green: "#1e7b45",
  lightgreen: "#5fb878",
  orange: "#ef8a2a",
  red: "#d9443f",
};
const bedRule = RULES.bedtime?.type === "bedtime" ? RULES.bedtime : null;
const BANDS = bedRule ? [...bedRule.bands, bedRule.late] : [];

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const monthLabel = (m: string) => `${MONTHS[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}`;
/** Axis labels: the year only on the first month and on each January. */
const monthAxis = (months: string[]) =>
  months.map((m, i) => (i === 0 || m.endsWith("-01") ? monthLabel(m) : MONTHS[Number(m.slice(5, 7)) - 1]!));
const clock = (minutesAfterNoon: number) => {
  const t = (minutesAfterNoon + 12 * 60) % (24 * 60);
  return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
};
const pct = (x: number | null) => (x === null ? "–" : `${Math.round(x * 100)}%`);

function formatMeasure(m: Measure, v: number | null): string {
  if (v === null) return "–";
  if (m === "rate") return pct(v);
  if (m === "minutes") return `${v} min`;
  if (m === "average") return v.toFixed(1);
  return String(v);
}

export function Reports({ meta, today }: { meta: Meta; today: IsoDate }) {
  const [log, setLog] = useState<Map<IsoDate, DayLog> | null>(null);
  const [state, setState] = useState<SkillsState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const active = meta.habits.filter((h) => !h.archived && h.kind !== "gt");
  const [habitId, setHabitId] = useState("breakfast");
  const [skill, setSkill] = useState<SkillId>("athlete");
  const [reviewWeek, setReviewWeek] = useState<IsoDate | null>(null);

  useEffect(() => {
    api
      .log("2000-01-01", today)
      .then((r) => {
        const l = new Map(Object.entries(r.entries));
        setLog(l);
        // Open on the latest finished week that has something to compare.
        let week = addDays(mondayOf(today), -7);
        for (let i = 0; i < 12 && !weeklyReview(l, week).comparable; i++) week = addDays(week, -7);
        setReviewWeek(weeklyReview(l, week).comparable ? week : addDays(mondayOf(today), -7));
      })
      .catch((e: Error) => setError(e.message));
    api.state(today).then(setState).catch((e: Error) => setError(e.message));
  }, [today]);

  const habit = meta.habits.find((h) => h.id === habitId)!;
  const names = new Map(meta.habits.map((h) => [h.id, h.name]));

  const heatmap = useMemo(() => {
    if (!log) return null;
    const dates = [...log.keys()].sort();
    const data = dates
      .filter((d) => log.get(d)?.[habit.id] !== undefined)
      .map((d) => {
        const view = cellView(habit, log.get(d)![habit.id]!);
        return [d, TONES.indexOf(view.tone), view.title ?? view.text];
      });
    const tonesUsed = [...new Set(data.map((d) => d[1] as number))].sort((a, b) => a - b);
    return {
      tonesUsed,
      option: {
        tooltip: {
          ...tooltipStyle,
          formatter: (p: { value: [string, number, string] }) => {
            const l = dayLabel(p.value[0]);
            return `${l.weekday} ${l.day} ${l.month}<br/><b>${p.value[2]}</b>`;
          },
        },
        visualMap: {
          type: "piecewise",
          show: false,
          dimension: 1,
          pieces: TONES.map((t, i) => ({ value: i, color: TONE_COLOURS[t] })),
        },
        calendar: {
          range: [dates[0] ?? today, today],
          cellSize: [22, 22],
          top: 28,
          left: 36,
          splitLine: { show: false },
          itemStyle: { color: "#f3f3f1", borderColor: INK.surface, borderWidth: 2 },
          yearLabel: { show: false },
          monthLabel: { color: INK.muted, fontSize: 11, nameMap: "EN" },
          dayLabel: { color: INK.muted, fontSize: 10, firstDay: 1, nameMap: ["Su", "Mo", "", "We", "", "Fr", ""] },
        },
        series: [{ type: "heatmap", coordinateSystem: "calendar", data, itemStyle: { borderColor: INK.surface, borderWidth: 2, borderRadius: 2 } }],
      },
    };
  }, [log, habit, today]);

  const trend = useMemo(() => {
    if (!log) return null;
    const rows = monthly(log, habit);
    const m = measureOf(habit);
    const scale = m === "rate" ? 100 : 1;
    return {
      measure: m,
      option: {
        grid: { left: 44, right: 12, top: 16, bottom: 28 },
        tooltip: {
          ...tooltipStyle,
          trigger: "axis",
          axisPointer: { type: "shadow", shadowStyle: { color: "rgba(0,0,0,0.04)" } },
          formatter: (ps: { dataIndex: number }[]) => {
            const r = rows[ps[0]!.dataIndex]!;
            return `${monthLabel(r.month)}<br/><b>${formatMeasure(m, r.value)}</b><br/><span style="color:${INK.muted}">${r.logged} days logged</span>`;
          },
        },
        xAxis: { type: "category", data: monthAxis(rows.map((r) => r.month)), ...axisStyle, splitLine: { show: false } },
        yAxis: {
          type: "value",
          ...axisStyle,
          max: m === "rate" ? 100 : undefined,
          axisLabel: { ...axisStyle.axisLabel, formatter: m === "rate" ? "{value}%" : "{value}" },
        },
        series: [
          {
            type: "bar",
            data: rows.map((r) => (r.value === null ? null : Math.round(r.value * scale * 10) / 10)),
            itemStyle: { color: SERIES[0], borderRadius: [4, 4, 0, 0] },
            barMaxWidth: 28,
          },
        ],
      },
    };
  }, [log, habit]);

  const skillTrend = useMemo(() => {
    if (!state?.monthlyXp.length) return null;
    const rows = state.monthlyXp;
    return {
      grid: { left: 44, right: 12, top: 16, bottom: 28 },
      tooltip: { ...tooltipStyle, trigger: "axis", axisPointer: { type: "shadow", shadowStyle: { color: "rgba(0,0,0,0.04)" } } },
      xAxis: { type: "category", data: monthAxis(rows.map((r) => r.month)), ...axisStyle, splitLine: { show: false } },
      yAxis: { type: "value", ...axisStyle, name: "XP", nameTextStyle: { color: INK.muted, fontSize: 11 } },
      series: [
        {
          type: "bar",
          name: meta.skills[skill],
          data: rows.map((r) => r.xp[skill]),
          itemStyle: { color: COLOURS[skill], borderRadius: [4, 4, 0, 0] },
          barMaxWidth: 28,
        },
      ],
    };
  }, [state, skill, meta]);

  const padel = useMemo(() => {
    if (!log) return null;
    const rows = padelMonthly(log);
    const types = [
      { key: "class", name: "Class" },
      { key: "game", name: "Game" },
      { key: "tournament", name: "Tournament" },
    ] as const;
    return {
      grid: { left: 44, right: 12, top: 36, bottom: 28 },
      legend: { top: 0, left: 0, itemWidth: 10, itemHeight: 10, icon: "roundRect", textStyle: { color: INK.secondary, fontSize: 12 } },
      tooltip: { ...tooltipStyle, trigger: "axis", axisPointer: { type: "shadow", shadowStyle: { color: "rgba(0,0,0,0.04)" } } },
      xAxis: { type: "category", data: monthAxis(rows.map((r) => r.month)), ...axisStyle, splitLine: { show: false } },
      yAxis: { type: "value", ...axisStyle, minInterval: 1 },
      series: types.map((t, i) => ({
        type: "bar",
        name: t.name,
        stack: "padel",
        data: rows.map((r) => r[t.key]),
        // 2px surface gap between stacked segments; only the top segment is rounded.
        itemStyle: { color: SERIES[i], borderColor: INK.surface, borderWidth: 1, borderRadius: i === types.length - 1 ? [4, 4, 0, 0] : 0 },
        barMaxWidth: 28,
      })),
    };
  }, [log]);

  const bed = useMemo(() => {
    if (!log) return null;
    const all = nights(log);
    const timed = all.filter((n) => n.minutes !== null);
    const late = all.length - timed.length;
    const lo = Math.min(...timed.map((n) => n.minutes!), 660);
    const hi = Math.max(...timed.map((n) => n.minutes!), 840);
    return {
      late,
      option: {
        grid: { left: 52, right: 12, top: 12, bottom: 28 },
        tooltip: {
          ...tooltipStyle,
          formatter: (p: { value: [string, number] }) => {
            const l = dayLabel(p.value[0]);
            return `Night before ${l.weekday} ${l.day} ${l.month}<br/><b>${clock(p.value[1])}</b>`;
          },
        },
        xAxis: {
          type: "time",
          ...axisStyle,
          splitLine: { show: false },
          splitNumber: 6,
          axisLabel: {
            ...axisStyle.axisLabel,
            hideOverlap: true,
            formatter: (v: number) => {
              const d = new Date(v);
              return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
            },
          },
        },
        yAxis: {
          type: "value",
          inverse: true,
          min: Math.floor(lo / 60) * 60,
          max: Math.ceil(hi / 60) * 60,
          interval: 60,
          ...axisStyle,
          axisLabel: { ...axisStyle.axisLabel, formatter: (v: number) => clock(v) },
        },
        series: [
          {
            type: "scatter",
            symbolSize: 8,
            data: timed.map((n) => ({
              value: [n.date, n.minutes],
              itemStyle: { color: DOT[n.colour] ?? INK.muted, borderColor: INK.surface, borderWidth: 2 },
            })),
            markLine: {
              silent: true,
              symbol: "none",
              label: { show: false },
              lineStyle: { color: INK.axis, type: "dashed", width: 1 },
              data: [{ yAxis: 720 }, { yAxis: 780 }],
            },
          },
        ],
      },
    };
  }, [log]);

  const nextDay = useMemo(() => (log ? nextDayEffect(log) : []), [log]);
  const review = useMemo(() => (log && reviewWeek ? weeklyReview(log, reviewWeek) : null), [log, reviewWeek]);

  if (error) return <div className="error">{error}</div>;
  if (!log || !state || !reviewWeek || !review) return <div className="panel">Loading…</div>;

  const started = today >= state.launchDate;
  const weekEnd = addDays(reviewWeek, 6);
  const fmt = (d: IsoDate) => {
    const l = dayLabel(d);
    return `${l.day} ${l.month}`;
  };

  return (
    <div className="reports">
      <section className="panel review">
        <div className="panel-head">
          <h2>Weekly review</h2>
          <div className="nav">
            <button className="btn" onClick={() => setReviewWeek(addDays(reviewWeek, -7))} aria-label="Previous week">‹</button>
            <span className="range">
              {fmt(reviewWeek)} – {fmt(weekEnd)}
            </span>
            <button className="btn" onClick={() => setReviewWeek(addDays(reviewWeek, 7))} disabled={addDays(reviewWeek, 7) > today} aria-label="Next week">›</button>
          </div>
        </div>
        {!review.comparable && <p className="muted">Nothing logged in this week or the week before, so there is nothing to compare.</p>}
        {review.comparable && (
          <div className="review-cols">
            <ChangeList title="Improved" changes={review.improved} names={names} empty="Nothing improved on the week before." />
            <ChangeList title="Slipped" changes={review.slipped} names={names} empty="Nothing slipped." />
            <div>
              <h3>Focus for next week</h3>
              {review.focus ? (
                <p className="focus">
                  <b>{names.get(review.focus.habitId)}</b>
                  <span>{review.focus.reason}</span>
                </p>
              ) : (
                <p className="muted">All weekly targets were met.</p>
              )}
            </div>
          </div>
        )}
      </section>

      <section className="panel">
        <div className="panel-head">
          <h2>Habit</h2>
          <select className="input" value={habitId} onChange={(e) => setHabitId(e.target.value)} aria-label="Habit">
            {active.map((h) => (
              <option key={h.id} value={h.id}>
                {h.name}
              </option>
            ))}
          </select>
        </div>
        {heatmap && (
          <>
            <Chart option={heatmap.option} height={210} label={`Calendar heatmap of ${habit.name}`} />
            <div className="legend">
              {heatmap.tonesUsed.map((i) => (
                <span key={i}>
                  <i style={{ background: TONE_COLOURS[TONES[i]!] }} />
                  {TONE_LABEL[habit.kind]?.[TONES[i]!] ?? TONES[i]}
                </span>
              ))}
            </div>
          </>
        )}
        {trend && (
          <>
            <h3>By month: {TREND_TITLE[trend.measure]}</h3>
            <Chart option={trend.option} height={200} label={`Monthly ${habit.name}`} />
          </>
        )}
      </section>

      <div className="reports-row">
        <section className="panel">
          <div className="panel-head">
            <h2>Skill XP by month</h2>
            <select className="input" value={skill} onChange={(e) => setSkill(e.target.value as SkillId)} aria-label="Skill">
              {SKILLS.map((s) => (
                <option key={s} value={s}>
                  {meta.skills[s]}
                </option>
              ))}
            </select>
          </div>
          {started && skillTrend ? (
            <Chart option={skillTrend} height={220} label={`Monthly XP for ${meta.skills[skill]}`} />
          ) : (
            <p className="muted empty">XP starts on Monday {fmt(state.launchDate)}. This chart fills in from then; imported history earns no XP.</p>
          )}
        </section>

        <section className="panel">
          <h2>Padel activities by month</h2>
          {padel && <Chart option={padel} height={220} label="Padel activities per month by type" />}
        </section>
      </div>

      <section className="panel">
        <h2>Bed time</h2>
        {bed && (
          <>
            <Chart option={bed.option} height={240} label="Bed time per night" />
            <div className="legend">
              {/* Late nights have no time, so they are not plotted and not in this legend. */}
              {BANDS.filter((b) => b !== bedRule?.late).map((b) => (
                <span key={b.label}>
                  <i className="dot" style={{ background: DOT[b.colour] }} />
                  {b.label}
                </span>
              ))}
              {bed.late > 0 && <span className="muted">{bed.late} nights logged as Late are not plotted.</span>}
            </div>
          </>
        )}
        <h3>The day after</h3>
        <table className="data-table">
          <thead>
            <tr>
              <th>Went to bed</th>
              <th>Nights</th>
              <th>Meals good next day</th>
              <th>Self-care done</th>
              <th>Gym next day</th>
            </tr>
          </thead>
          <tbody>
            {nextDay.map((r) => (
              <tr key={r.band}>
                <td>
                  <i className="dot" style={{ background: DOT[r.colour] }} />
                  {r.band}
                </td>
                <td>{r.nights}</td>
                <td>{pct(r.meals)}</td>
                <td>{pct(r.selfCare)}</td>
                <td>{pct(r.gym)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="muted small">Meals count ok as half. Only days that were logged count.</p>
      </section>
    </div>
  );
}

const TREND_TITLE: Record<Measure, string> = {
  rate: "share of logged days at their best",
  count: "times per month",
  minutes: "minutes per month",
  average: "average",
};

const TONE_LABEL: Partial<Record<string, Partial<Record<Tone, string>>>> = {
  meal: { good: "Good", ok: "ok", bad: "Bad" },
  yesno: { good: "Yes", bad: "No" },
  gym: { good: "Session" },
  minutes: { good: "Read", bad: "0 min" },
  padel: { class: "Class or game", tournament: "With tournament" },
  bedtime: { good: "Before 00:00", ok: "00:00–00:59", orange: "01:00–01:59", red: "02:00 or later, or Late" },
};

function ChangeList({ title, changes, names, empty }: { title: string; changes: Change[]; names: Map<string, string>; empty: string }) {
  return (
    <div>
      <h3>{title}</h3>
      {changes.length ? (
        <ul className="changes">
          {changes.map((c) => (
            <li key={c.habitId}>
              <span>{names.get(c.habitId)}</span>
              <span className="change-values">
                {formatMeasure(c.measure, c.before)} → <b>{formatMeasure(c.measure, c.after)}</b>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted">{empty}</p>
      )}
    </div>
  );
}
