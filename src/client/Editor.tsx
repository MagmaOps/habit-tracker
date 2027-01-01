import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Habit } from "../core/habits.js";
import { GYM_NONE, LATE, type Padel, PADEL_NONE, type Value } from "../core/values.js";
import { dayLabel, padelSummary, parseTime } from "./cells.js";

export interface Anchor {
  top: number;
  left: number;
  bottom: number;
}

function Popover({ anchor, title, onClose, children }: { anchor: Anchor; title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ top: anchor.bottom + 4, left: anchor.left });

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const { width, height } = el.getBoundingClientRect();
    const left = Math.max(8, Math.min(anchor.left, window.innerWidth - width - 8));
    const below = anchor.bottom + 4;
    const top = below + height > window.innerHeight - 8 ? Math.max(8, anchor.top - height - 4) : below;
    setPos({ top, left });
  }, [anchor]);

  useEffect(() => {
    const down = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && onClose();
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("mousedown", down);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("mousedown", down);
      document.removeEventListener("keydown", key);
    };
  }, [onClose]);

  return (
    <div ref={ref} className="popover" style={pos} role="dialog" aria-label={title}>
      <div className="popover-title">{title}</div>
      {children}
    </div>
  );
}

const dateTitle = (date: string) => {
  const d = dayLabel(date);
  return `${d.weekday} ${d.day} ${d.month}`;
};

interface EditorProps {
  habit: Habit;
  date: string;
  value: Value | undefined;
  anchor: Anchor;
  onSet: (value: Value | null) => void;
  onClose: () => void;
}

export function Editor({ habit, date, value, anchor, onSet, onClose }: EditorProps) {
  const set = (v: Value | null, close = true) => {
    onSet(v);
    if (close) onClose();
  };
  const clear = value !== undefined && (
    <button className="btn btn-quiet" onClick={() => set(null)}>
      Clear
    </button>
  );
  const title = habit.kind === "bedtime" ? `Bed time, night before ${dateTitle(date)}` : `${habit.name}, ${dateTitle(date)}`;

  return (
    <Popover anchor={anchor} title={title} onClose={onClose}>
      {habit.kind === "meal" && (
        <div className="row">
          {(["good", "ok", "bad"] as const).map((m) => (
            <button key={m} className={`btn tone-${m}${value === m ? " selected" : ""}`} onClick={() => set(m)}>
              {m === "good" ? "Good" : m === "ok" ? "ok" : "Bad"}
            </button>
          ))}
          {clear}
        </div>
      )}
      {(habit.kind === "gym" || habit.kind === "gt") && (
        <div className="row">
          {habit.kind === "gym" && (
            <button className={`btn tone-bad${value === GYM_NONE ? " selected" : ""}`} onClick={() => set(GYM_NONE)}>
              No
            </button>
          )}
          {(habit.kind === "gym" ? [1, 2, 3, 4, 5] : [0, 1, 2, 3]).map((n) => (
            <button key={n} className={`btn${value === n ? " selected" : ""}`} onClick={() => set(n)}>
              {n}
            </button>
          ))}
          {clear}
        </div>
      )}
      {habit.kind === "minutes" && <MinutesEditor value={value as number | undefined} onSet={(v) => set(v, false)} />}
      {habit.kind === "padel" && <PadelEditor value={value as Padel | undefined} onSet={(v) => set(v, false)} onNone={() => set(PADEL_NONE)} />}
      {habit.kind === "bedtime" && <BedtimeEditor value={value as string | undefined} onSet={set} clear={clear} />}
    </Popover>
  );
}

/** Reading goes up and down in steps of 5 minutes; going down to 0 clears the cell. */
function MinutesEditor({ value, onSet }: { value: number | undefined; onSet: (v: number | null) => void }) {
  const total = value ?? 0;
  return (
    <>
      <div className="big">{total} min</div>
      <div className="row">
        <button className="btn" onClick={() => onSet(total - 5 > 0 ? total - 5 : null)} disabled={total === 0}>
          −5 min
        </button>
        <button className="btn" onClick={() => onSet(total + 5)}>
          +5 min
        </button>
      </div>
    </>
  );
}

/** Counters stay open for several taps; "No padel" closes like the gym buttons do. */
function PadelEditor({ value, onSet, onNone }: { value: Padel | undefined; onSet: (v: Padel | null) => void; onNone: () => void }) {
  const p = value ?? PADEL_NONE;
  const none = value !== undefined && p.class + p.game + p.tournament === 0;
  const change = (key: keyof Padel, d: number) => {
    const next = { ...p, [key]: Math.max(0, p[key] + d) };
    onSet(next.class + next.game + next.tournament > 0 ? next : null);
  };
  return (
    <>
      {(["class", "game", "tournament"] as const).map((key) => (
        <div key={key} className="row counter">
          <span className="counter-label">{key[0]!.toUpperCase() + key.slice(1)}</span>
          <button className="btn" onClick={() => change(key, -1)} disabled={p[key] === 0} aria-label={`One less ${key}`}>−</button>
          <span className="counter-value">{p[key]}</span>
          <button className="btn" onClick={() => change(key, 1)} aria-label={`One more ${key}`}>+</button>
        </div>
      ))}
      <div className="row">
        <button className={`btn tone-bad${none ? " selected" : ""}`} onClick={onNone}>
          No padel
        </button>
      </div>
      <div className="hint">{!value ? "Nothing logged" : none ? "No padel today" : padelSummary(value, true)}</div>
    </>
  );
}

/** A 24-hour time box. The browser's own time picker follows the system's 12/24-hour setting, so this is plain text. */
export function TimeInput({ value, onChange, autoFocus, label }: { value: string; onChange: (v: string) => void; autoFocus?: boolean; label: string }) {
  const invalid = value.trim() !== "" && parseTime(value) === null;
  const ref = useRef<HTMLInputElement>(null);
  // Start with the current time selected, so typing replaces it.
  useEffect(() => {
    if (autoFocus) ref.current?.select();
  }, [autoFocus]);
  return (
    <input
      ref={ref}
      onFocus={(e) => e.currentTarget.select()}
      className={`input time-input${invalid ? " invalid" : ""}`}
      type="text"
      inputMode="numeric"
      placeholder="23:30"
      maxLength={5}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      autoFocus={autoFocus}
      aria-label={`${label}, 24-hour time`}
      aria-invalid={invalid}
      title="24-hour time, e.g. 23:30 or 0:45"
    />
  );
}

function BedtimeEditor({ value, onSet, clear }: { value: string | undefined; onSet: (v: string | null) => void; clear: ReactNode }) {
  const [typed, setTyped] = useState(value && value !== LATE ? value : "");
  const time = parseTime(typed);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (time) onSet(time);
      }}
    >
      <div className="row">
        <TimeInput value={typed} onChange={setTyped} autoFocus label="Bed time" />
        <button className="btn" type="submit" disabled={!time}>Save</button>
      </div>
      <div className="row">
        <button type="button" className={`btn tone-red${value === LATE ? " selected" : ""}`} onClick={() => onSet(LATE)}>
          Late
        </button>
        {clear}
      </div>
    </form>
  );
}

export function NoteEditor({ date, text, anchor, onSave, onClose }: { date: string; text: string; anchor: Anchor; onSave: (t: string) => void; onClose: () => void }) {
  const [draft, setDraft] = useState(text);
  return (
    <Popover anchor={anchor} title={`Note, ${dateTitle(date)}`} onClose={onClose}>
      <textarea className="input note" value={draft} onChange={(e) => setDraft(e.target.value)} rows={5} autoFocus aria-label="Note" />
      <div className="row">
        <button
          className="btn"
          onClick={() => {
            onSave(draft);
            onClose();
          }}
        >
          Save
        </button>
      </div>
    </Popover>
  );
}
