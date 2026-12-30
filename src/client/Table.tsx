import { Fragment } from "react";
import { type IsoDate, weekdayIndex } from "../core/dates.js";
import { type Habit, SKILLS, type SkillId } from "../core/habits.js";
import type { Value } from "../core/values.js";
import { dailyTargetStatus, type DayLog } from "../core/xp.js";
import { DAILY_TARGETS, type DailyTarget } from "../core/xp.config.js";
import type { Meta } from "./api.js";
import { cellView, dayLabel, targetLabel } from "./cells.js";
import type { Anchor } from "./Editor.js";

/** Groups with an "All" button that marks every habit in them done for the day. */
const ALL_BUTTON_GROUPS: ReadonlySet<string> = new Set(["selfcare", "supplements"]);

/** Daily targets shown as a count in the group header. Sleep is left out: the bed time cell's colour already shows it. */
const TABLE_TARGETS: ReadonlyMap<string, DailyTarget> = new Map(DAILY_TARGETS.filter((t) => t.id !== "sleep").map((t) => [t.skill, t]));

interface TableProps {
  meta: Meta;
  days: IsoDate[];
  entries: Record<IsoDate, DayLog>;
  notes: Record<IsoDate, string>;
  today: IsoDate;
  onEdit: (habit: Habit, date: IsoDate, anchor: Anchor) => void;
  onSet: (date: IsoDate, habitId: string, value: Value | null) => void;
  onAll: (date: IsoDate, habits: Habit[]) => void;
  onNote: (date: IsoDate, anchor: Anchor) => void;
}

const anchorOf = (el: HTMLElement): Anchor => {
  const r = el.getBoundingClientRect();
  return { top: r.top, left: r.left, bottom: r.bottom };
};

/** Yes/no cells cycle on click: blank, Yes, No, blank. */
const nextYesNo = (v: Value | undefined): boolean | null => (v === undefined ? true : v === true ? false : null);

export function Table({ meta, days, entries, notes, today, onEdit, onSet, onAll, onNote }: TableProps) {
  const active = meta.habits.filter((h) => !h.archived);
  const groups: { key: SkillId | "other"; name: string; habits: Habit[] }[] = [
    ...SKILLS.map((s) => ({ key: s, name: meta.skills[s], habits: active.filter((h) => h.skill === s) })),
    { key: "other" as const, name: "Other", habits: active.filter((h) => !h.skill) },
  ].filter((g) => g.habits.length);

  const dayClass = (date: IsoDate) =>
    [
      weekdayIndex(date) === 0 && "week-start",
      date === today && "today",
      date > today && "future",
      date < meta.launchDate && "history",
    ]
      .filter(Boolean)
      .join(" ");

  return (
    <div className="table-wrap">
      <table className="grid">
        <thead>
          <tr>
            <th className="label-col corner" />
            {days.map((d) => {
              const l = dayLabel(d);
              return (
                <th key={d} className={`day ${dayClass(d)}`} title={d < meta.launchDate ? "Imported history, earns no XP" : undefined}>
                  <span className="weekday">{l.weekday}</span>
                  <span className="daynum">{l.day}</span>
                  {(l.day === 1 || d === days[0]) && <span className="month">{l.month}</span>}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {groups.map((g) => (
            <Fragment key={g.key}>
              <tr className="group">
                <th className="label-col">{g.name}</th>
                {days.map((d) => (
                  <td key={d} className={dayClass(d)}>
                    {d <= today && (ALL_BUTTON_GROUPS.has(g.key) || TABLE_TARGETS.has(g.key)) && (
                      <GroupCell
                        day={entries[d]}
                        habits={g.habits}
                        group={g.name}
                        target={TABLE_TARGETS.get(g.key)}
                        onAll={ALL_BUTTON_GROUPS.has(g.key) ? () => onAll(d, g.habits) : undefined}
                      />
                    )}
                  </td>
                ))}
              </tr>
              {g.habits.map((h) => (
                <tr key={h.id}>
                  <th className="label-col habit">
                    {h.kind === "bedtime" ? "Bed time (night before)" : h.name}
                    <span className="target">{targetLabel(meta.rules[h.id])}</span>
                  </th>
                  {days.map((d) => {
                    const v = entries[d]?.[h.id];
                    const view = v === undefined ? null : cellView(h, v);
                    const disabled = d > today;
                    return (
                      <td key={d} className={dayClass(d)}>
                        <button
                          className={`cell${view ? ` tone-${view.tone}` : ""}`}
                          disabled={disabled}
                          title={view?.title}
                          aria-label={`${h.name} ${d}${view ? `: ${view.title ?? view.text}` : ""}`}
                          onClick={(e) =>
                            h.kind === "yesno" ? onSet(d, h.id, nextYesNo(v)) : onEdit(h, d, anchorOf(e.currentTarget))
                          }
                        >
                          {view?.text}
                        </button>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </Fragment>
          ))}
          <tr className="group">
            <th className="label-col">Note</th>
            {days.map((d) => (
              <td key={d} className={dayClass(d)}>
                <button
                  className={`cell note-cell${notes[d] ? " has-note" : ""}`}
                  disabled={d > today}
                  title={notes[d]}
                  aria-label={`Note ${d}`}
                  onClick={(e) => onNote(d, anchorOf(e.currentTarget))}
                >
                  {notes[d] ? "✎" : ""}
                </button>
              </td>
            ))}
          </tr>
        </tbody>
      </table>
    </div>
  );
}

/**
 * Group header cell. Shows the day's daily-target count (e.g. "2/3", green when met) once
 * something is logged; for groups with an "All" button, clicking it marks every habit done.
 */
function GroupCell({ day, habits, group, target, onAll }: { day: DayLog | undefined; habits: Habit[]; group: string; target?: DailyTarget; onAll?: () => void }) {
  const all = habits.every((h) => day?.[h.id] === true);
  const status = target ? dailyTargetStatus(day, target) : null;
  const shown = status && status.logged > 0;
  const tone = shown ? (status.met ? " met" : " short") : "";
  const label = all ? "✓" : shown ? `${status.done}/${status.total}` : "All";
  const title = [status && `Target: ${target!.label}`, onAll && !all && `Click to mark all ${group.toLowerCase()} done`].filter(Boolean).join(". ");

  if (!onAll) {
    return shown ? (
      <span className={`all-btn target-chip${tone}`} title={title}>
        {label}
      </span>
    ) : null;
  }
  return (
    <button className={`all-btn${all ? " done" : tone}`} onClick={onAll} disabled={all} title={title}>
      {label}
    </button>
  );
}
