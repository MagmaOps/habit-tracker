// Dates are ISO strings (YYYY-MM-DD). All math is done in UTC so local DST never shifts a day.

export type IsoDate = string;

const DAY_MS = 86_400_000;

export function toMs(date: IsoDate): number {
  return Date.parse(`${date}T00:00:00Z`);
}

export function fromMs(ms: number): IsoDate {
  return new Date(ms).toISOString().slice(0, 10);
}

export function addDays(date: IsoDate, n: number): IsoDate {
  return fromMs(toMs(date) + n * DAY_MS);
}

/** 0 = Monday ... 6 = Sunday. */
export function weekdayIndex(date: IsoDate): number {
  return (new Date(toMs(date)).getUTCDay() + 6) % 7;
}

export function mondayOf(date: IsoDate): IsoDate {
  return addDays(date, -weekdayIndex(date));
}

export function* eachDay(from: IsoDate, to: IsoDate): Generator<IsoDate> {
  for (let ms = toMs(from), end = toMs(to); ms <= end; ms += DAY_MS) yield fromMs(ms);
}
