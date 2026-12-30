import { lazy, Suspense, useCallback, useEffect, useState } from "react";
import { addDays, eachDay, type IsoDate, mondayOf } from "../core/dates.js";
import type { Habit } from "../core/habits.js";
import { LATE, type Value } from "../core/values.js";
import { api, type LogRange, type Meta } from "./api.js";
import { cellView, dayLabel, localToday, parseTime } from "./cells.js";
import { type Anchor, Editor, NoteEditor, TimeInput } from "./Editor.js";
import { SkillsPanel, type SkillsState } from "./SkillsPanel.js";
import { Table } from "./Table.js";

type Editing =
  | { kind: "entry"; habit: Habit; date: IsoDate; anchor: Anchor }
  | { kind: "note"; date: IsoDate; anchor: Anchor }
  | null;

/** Narrowest day column before a week no longer fits; extra width stretches the columns instead. */
const MIN_CELL = 44;
const LABEL_W = 210;
const MIN_WEEKS = 3;

/** How many whole weeks fit in the given table width. */
const weeksFor = (width: number) => Math.max(MIN_WEEKS, Math.floor((width - LABEL_W - 4) / (MIN_CELL * 7 + 2)));

// Reports pull in the chart library, so load them only when opened.
const Reports = lazy(() => import("./Reports.js").then((m) => ({ default: m.Reports })));

export function App() {
  const today = localToday();
  const [meta, setMeta] = useState<Meta | null>(null);
  const [weeks, setWeeks] = useState(MIN_WEEKS);
  const [offset, setOffset] = useState(0); // weeks back from the current one
  const [data, setData] = useState<LogRange>({ entries: {}, notes: {} });
  const [editing, setEditing] = useState<Editing>(null);
  const [error, setError] = useState<string | null>(null);

  // Fit as many weeks as the table area allows, re-measured when the window resizes.
  const tableArea = useCallback((el: HTMLDivElement | null) => {
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => entry && setWeeks(weeksFor(entry.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // The last column is always the Sunday of next week, so one empty week sits ahead.
  const lastMonday = addDays(mondayOf(today), (offset + 1) * 7);
  const from = addDays(lastMonday, -(weeks - 1) * 7);
  const to = addDays(lastMonday, 6);
  const days = [...eachDay(from, to)];

  const [skills, setSkills] = useState<SkillsState | null>(null);
  const [view, setView] = useState<"table" | "reports">(location.hash === "#reports" ? "reports" : "table");

  useEffect(() => {
    const onHash = () => setView(location.hash === "#reports" ? "reports" : "table");
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  const reload = useCallback(() => api.log(from, to).then(setData).catch((e: Error) => setError(e.message)), [from, to]);
  const reloadSkills = useCallback(
    () => api.state(today).then(setSkills).catch((e: Error) => setError(e.message)),
    [today],
  );

  useEffect(() => {
    api.meta().then(setMeta).catch((e: Error) => setError(e.message));
  }, []);
  useEffect(() => {
    void reload();
  }, [reload]);
  useEffect(() => {
    void reloadSkills();
  }, [reloadSkills]);

  const setEntry = useCallback(
    (date: IsoDate, habitId: string, value: Value | null) => {
      setData((d) => {
        const day = { ...d.entries[date] };
        if (value === null) delete day[habitId];
        else day[habitId] = value;
        return { ...d, entries: { ...d.entries, [date]: day } };
      });
      api
        .setEntry(date, habitId, value)
        .then(() => reloadSkills())
        .catch((e: Error) => {
          setError(`Could not save: ${e.message}`);
          void reload();
        });
    },
    [reload, reloadSkills],
  );

  const setNote = (date: IsoDate, text: string) => {
    setData((d) => ({ ...d, notes: { ...d.notes, [date]: text } }));
    api.setNote(date, text).catch((e: Error) => {
      setError(`Could not save note: ${e.message}`);
      void reload();
    });
  };

  if (!meta) return <div className="page">{error ? <div className="error">{error}</div> : "Loading…"}</div>;

  const bedtime = meta.habits.find((h) => h.id === "bedtime")!;

  return (
    <div className="page">
      <header className="toolbar">
        <h1>Habits</h1>
        <nav className="tabs" aria-label="View">
          <a href="#" className={view === "table" ? "active" : ""} aria-current={view === "table" ? "page" : undefined}>
            Table
          </a>
          <a href="#reports" className={view === "reports" ? "active" : ""} aria-current={view === "reports" ? "page" : undefined}>
            Reports
          </a>
        </nav>
        {view === "table" && (
          <>
            <div className="nav">
              <button className="btn" onClick={() => setOffset((o) => o - 1)} aria-label="Previous week">‹</button>
              <button className="btn" onClick={() => setOffset(0)} disabled={offset === 0}>This week</button>
              <button className="btn" onClick={() => setOffset((o) => o + 1)} disabled={offset === 0} aria-label="Next week">›</button>
              <span className="range">
                {fmt(from)} – {fmt(to)}
              </span>
            </div>
            {offset === 0 && (
              <LastNight
                value={data.entries[today]?.bedtime as string | undefined}
                habit={bedtime}
                onSet={(v) => setEntry(today, "bedtime", v)}
              />
            )}
          </>
        )}
      </header>

      {error && (
        <div className="error" role="alert">
          {error}
          <button className="btn btn-quiet" onClick={() => setError(null)}>Dismiss</button>
        </div>
      )}

      {view === "reports" && (
        <Suspense fallback={<div className="panel">Loading…</div>}>
          <Reports meta={meta} today={today} />
        </Suspense>
      )}

      {view === "table" && (
        <div className="layout">
          <div className="table-area" ref={tableArea}>
            <Table
              meta={meta}
              days={days}
              entries={data.entries}
              notes={data.notes}
              today={today}
              onEdit={(habit, date, anchor) => setEditing({ kind: "entry", habit, date, anchor })}
              onSet={setEntry}
              onAll={(date, habits) => habits.forEach((h) => data.entries[date]?.[h.id] !== true && setEntry(date, h.id, true))}
              onNote={(date, anchor) => setEditing({ kind: "note", date, anchor })}
            />
          </div>
          <SkillsPanel state={skills} meta={meta} />
        </div>
      )}

      {editing?.kind === "entry" && (
        <Editor
          key={`${editing.date}-${editing.habit.id}`}
          habit={editing.habit}
          date={editing.date}
          value={data.entries[editing.date]?.[editing.habit.id]}
          anchor={editing.anchor}
          onSet={(v) => setEntry(editing.date, editing.habit.id, v)}
          onClose={() => setEditing(null)}
        />
      )}
      {editing?.kind === "note" && (
        <NoteEditor
          key={editing.date}
          date={editing.date}
          text={data.notes[editing.date] ?? ""}
          anchor={editing.anchor}
          onSave={(t) => setNote(editing.date, t)}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}

const fmt = (d: IsoDate) => {
  const l = dayLabel(d);
  return `${l.day} ${l.month}`;
};

/** Bed time is typed in the morning and belongs to today: the day you woke up, as sleep trackers file it. */
function LastNight({ value, habit, onSet }: { value: string | undefined; habit: Habit; onSet: (v: string | null) => void }) {
  const [typed, setTyped] = useState("");
  const time = parseTime(typed);
  const view = value === undefined ? null : cellView(habit, value);
  return (
    <form
      className="last-night"
      onSubmit={(e) => {
        e.preventDefault();
        if (time) {
          onSet(time);
          setTyped("");
        }
      }}
    >
      <span>Last night's bed time:</span>
      {view && <span className={`chip tone-${view.tone}`}>{view.text}</span>}
      <TimeInput value={typed} onChange={setTyped} label="Last night's bed time" />
      <button className="btn" type="submit" disabled={!time}>Save</button>
      <button className="btn tone-red" type="button" onClick={() => onSet(LATE)}>Late</button>
    </form>
  );
}
