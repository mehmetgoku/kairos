/** Calendar dates are plain "YYYY-MM-DD" strings (no timezone math inside the engine). */
export type DateStr = string;

const DAY = 86_400_000;

export function toMs(d: DateStr): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d);
  if (!m) throw new Error(`Invalid date: ${d}`);
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

export function fromMs(ms: number): DateStr {
  return new Date(ms).toISOString().slice(0, 10);
}

export function addDays(d: DateStr, n: number): DateStr {
  return fromMs(toMs(d) + n * DAY);
}

export function diffDays(a: DateStr, b: DateStr): number {
  return Math.round((toMs(a) - toMs(b)) / DAY);
}

/** ISO weekday: 1 = Monday ... 7 = Sunday. */
export function isoWeekday(d: DateStr): number {
  const w = new Date(toMs(d)).getUTCDay();
  return w === 0 ? 7 : w;
}

export function daysInMonth(year: number, month1: number): number {
  return new Date(Date.UTC(year, month1, 0)).getUTCDate();
}

export function parts(d: DateStr): { y: number; m: number; d: number } {
  return { y: Number(d.slice(0, 4)), m: Number(d.slice(5, 7)), d: Number(d.slice(8, 10)) };
}

/** Start of the week containing d. weekStart: 1 = Monday (default) ... 7 = Sunday. */
export function weekStart(d: DateStr, start = 1): DateStr {
  const back = (isoWeekday(d) - start + 7) % 7;
  return addDays(d, -back);
}

export function monthKey(d: DateStr): string {
  return d.slice(0, 7);
}

export function eachDay(from: DateStr, to: DateStr): DateStr[] {
  const out: DateStr[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
  return out;
}

/**
 * Converts an instant to the user's calendar day.
 * tzOffsetMin: minutes east of UTC (Istanbul = 180).
 * dayStartHour: the "day" begins at this local hour (e.g. 3 => 02:30 still counts as yesterday).
 */
export function dayOf(ms: number, tzOffsetMin: number, dayStartHour = 0): DateStr {
  return fromMs(ms + tzOffsetMin * 60_000 - dayStartHour * 3_600_000);
}

export function hourOf(ms: number, tzOffsetMin: number): number {
  return new Date(ms + tzOffsetMin * 60_000).getUTCHours();
}
