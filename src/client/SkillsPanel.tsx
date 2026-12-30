import type { IsoDate } from "../core/dates.js";
import { SKILLS, type SkillId } from "../core/habits.js";
import type { SkillState, WeekDailyTarget, WeekProgress } from "../core/xp.js";
import type { Meta } from "./api.js";
import { dayLabel } from "./cells.js";

export interface SkillsState {
  launchDate: IsoDate;
  today: IsoDate;
  skills: Record<SkillId, SkillState>;
  overall: SkillState;
  week: WeekProgress[];
  daily: WeekDailyTarget[];
  monthlyXp: { month: string; xp: Record<SkillId, number> }[];
}

/**
 * One segment per level up to the best level reached. Finished levels are solid, the current
 * level fills by progress, and levels lost since the peak are a faded tint of the same colour.
 */
function LevelBar({ s, label, colour }: { s: SkillState; label: string; colour: string }) {
  const segments = Math.max(s.peakLevel, s.level);
  const lost = s.peakLevel > s.level;
  return (
    <div className="skill" style={{ "--skill": colour } as React.CSSProperties}>
      <div className="skill-head">
        <span className="skill-name">{label}</span>
        <span className="skill-level">
          Level {s.level}
          {lost && <span className="skill-best">, best {s.peakLevel}</span>}
        </span>
      </div>
      <div className="bar" role="img" aria-label={`${label}: level ${s.level}${lost ? `, best ${s.peakLevel}` : ""}, ${s.into} of ${s.needed} XP into this level`}>
        {Array.from({ length: segments }, (_, i) => {
          const n = i + 1;
          const fill = n < s.level ? 1 : n === s.level ? s.into / s.needed : 0;
          return (
            <div key={n} className={`seg${n > s.level ? " lost" : ""}`}>
              <div className="seg-fill" style={{ width: `${fill * 100}%` }} />
            </div>
          );
        })}
      </div>
      <div className="skill-xp">
        {s.xp} XP · {s.needed - s.into} to level {s.level + 1}
      </div>
    </div>
  );
}

export const COLOURS: Record<SkillId | "overall", string> = {
  overall: "#2f6fde",
  nutrition: "#1e7b45",
  athlete: "#d0612b",
  selfcare: "#c2477f",
  supplements: "#7a5bd1",
  cats: "#b08417",
  mind: "#2b8fa8",
  social: "#3d7fe0",
  sleep: "#4a4fa3",
};

export function SkillsPanel({ state, meta }: { state: SkillsState | null; meta: Meta }) {
  if (!state) return null;
  const started = state.today >= state.launchDate;
  const l = dayLabel(state.launchDate);
  const names = new Map(meta.habits.map((h) => [h.id, h.name]));

  return (
    <aside className="side">
      <section className="panel">
        <h2>Skills</h2>
        {!started && (
          <p className="panel-note">
            XP starts on Monday {l.day} {l.month}. Imported history earns none, so every skill starts at level 1.
          </p>
        )}
        <LevelBar s={state.overall} label="Overall" colour={COLOURS.overall} />
        <div className="skills">
          {SKILLS.map((id) => (
            <LevelBar key={id} s={state.skills[id]} label={meta.skills[id]} colour={COLOURS[id]} />
          ))}
        </div>
      </section>

      <section className="panel">
        <h2>This week</h2>
        <ul className="week-list">
          {state.week.map((w) => {
            const met = w.done >= w.target;
            return (
              <li key={w.habitId} className={met ? "met" : ""}>
                <span>{names.get(w.habitId)}</span>
                <span className="week-bar" aria-hidden>
                  <span style={{ width: `${Math.min(1, w.done / w.target) * 100}%` }} />
                </span>
                <span className="week-count">
                  {w.done}/{w.target}
                  {w.unit === "min" ? " min" : ""}
                </span>
              </li>
            );
          })}
          {state.daily.map((d) => {
            const met = d.judged > 0 && d.met === d.judged;
            return (
              <li key={d.id} className={met ? "met" : ""} title={`Days this week with ${d.label}, out of days logged. +${d.xp} XP each day`}>
                <span>
                  {meta.skills[d.id]}
                  <span className="week-target">{d.label}</span>
                </span>
                <span className="week-bar" aria-hidden>
                  <span style={{ width: `${d.judged ? (d.met / d.judged) * 100 : 0}%` }} />
                </span>
                <span className="week-count">
                  {d.met}/{d.judged} days
                </span>
              </li>
            );
          })}
        </ul>
      </section>
    </aside>
  );
}
