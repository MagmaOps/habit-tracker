import type { IsoDate } from "../core/dates.js";
import type { Habit, SkillId } from "../core/habits.js";
import type { Value } from "../core/values.js";
import type { DayLog } from "../core/xp.js";
import type { Rule } from "../core/xp.config.js";
import type { SkillsState } from "./SkillsPanel.js";

export interface Meta {
  habits: Habit[];
  skills: Record<SkillId, string>;
  rules: Record<string, Rule>;
  launchDate: IsoDate;
}

export interface LogRange {
  entries: Record<IsoDate, DayLog>;
  notes: Record<IsoDate, string>;
}

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((body as { error?: string }).error ?? `${res.status} ${res.statusText}`);
  return body as T;
}

const put = (body: unknown): RequestInit => ({
  method: "PUT",
  headers: { "content-type": "application/json" },
  body: JSON.stringify(body),
});

export const api = {
  meta: () => call<Meta>("/api/meta"),
  log: (from: IsoDate, to: IsoDate) => call<LogRange>(`/api/log?from=${from}&to=${to}`),
  state: (today: IsoDate) => call<SkillsState>(`/api/state?today=${today}`),
  setEntry: (date: IsoDate, habitId: string, value: Value | null) =>
    call<{ value: Value | null }>(`/api/entries/${date}/${habitId}`, put({ value })),
  setNote: (date: IsoDate, text: string) => call<{ text: string }>(`/api/notes/${date}`, put({ text })),
};
