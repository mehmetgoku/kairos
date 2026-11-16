import { type DateStr, addDays, dayOf, diffDays, eachDay, isoWeekday, monthKey, parts, weekStart, daysInMonth } from "./dates";
import { type DayCell, type HabitDef, type HabitLog, completionRate, computeStreaks, dayCells } from "./habits";
import { isFlexible } from "./frequency";
import type { FocusSession } from "./focus";

export interface DateRange {
  from: DateStr;
  to: DateStr;
}

export const rangeDays = (r: DateRange) => diffDays(r.to, r.from) + 1;

export type RangePreset = "today" | "week" | "month" | "year" | "7d" | "30d" | "90d";

export function presetRange(p: RangePreset, today: DateStr, wkStart = 1): DateRange {
  switch (p) {
    case "today": return { from: today, to: today };
    case "week": return { from: weekStart(today, wkStart), to: today };
    case "month": return { from: `${monthKey(today)}-01`, to: today };
    case "year": return { from: `${today.slice(0, 4)}-01-01`, to: today };
    case "7d": return { from: addDays(today, -6), to: today };
    case "30d": return { from: addDays(today, -29), to: today };
    case "90d": return { from: addDays(today, -89), to: today };
  }
}

/** The period to compare against: week-to-date vs last week's same days, month vs last month, etc. */
export function previousRange(p: RangePreset, r: DateRange, wkStart = 1): DateRange {
  const len = rangeDays(r);
  if (p === "week") {
    const from = addDays(r.from, -7);
    return { from, to: addDays(from, len - 1) };
  }
  if (p === "month") {
    const { y, m } = parts(r.from);
    const py = m === 1 ? y - 1 : y;
    const pm = m === 1 ? 12 : m - 1;
    const from = `${py}-${String(pm).padStart(2, "0")}-01`;
    const end = `${py}-${String(pm).padStart(2, "0")}-${String(daysInMonth(py, pm)).padStart(2, "0")}`;
    const to = addDays(from, len - 1);
    return { from, to: to < end ? to : end };
  }
  if (p === "year") {
    const y = parts(r.from).y - 1;
    const from = `${y}-01-01`;
    const to = `${y}-${r.to.slice(5)}`;
    return { from, to: to > `${y}-12-31` ? `${y}-12-31` : to };
  }
  void wkStart;
  return { from: addDays(r.from, -len), to: addDays(r.from, -1) };
}

export interface AnalyticsOptions {
  tzOffsetMin: number;
  dayStartHour: number;
}

export const sessionDay = (s: FocusSession, o: AnalyticsOptions) => dayOf(s.startedAt, o.tzOffsetMin, o.dayStartHour);

/** Focus seconds for every day in the range (zero-filled). */
export function dailyFocus(sessions: FocusSession[], r: DateRange, o: AnalyticsOptions): Record<DateStr, number> {
  const out: Record<DateStr, number> = {};
  for (const d of eachDay(r.from, r.to)) out[d] = 0;
  for (const s of sessions) {
    if (s.type !== "focus") continue;
    const d = sessionDay(s, o);
    if (d in out) out[d]! += s.actualSec;
  }
  return out;
}

export type Granularity = "day" | "week" | "month";

export function autoGranularity(r: DateRange): Granularity {
  const n = rangeDays(r);
  return n <= 45 ? "day" : n <= 200 ? "week" : "month";
}

export interface Bucket {
  start: DateStr;
  value: number;
}

export function bucketSeries(daily: Record<DateStr, number>, g: Granularity, wkStart = 1): Bucket[] {
  const m = new Map<string, Bucket>();
  for (const d of Object.keys(daily).sort()) {
    const key = g === "day" ? d : g === "week" ? weekStart(d, wkStart) : `${monthKey(d)}-01`;
    const b = m.get(key) ?? { start: key, value: 0 };
    b.value += daily[d]!;
    m.set(key, b);
  }
  return [...m.values()];
}

/** Total/average per ISO weekday (1 = Monday) over the days in the series. */
export function weekdayTotals(daily: Record<DateStr, number>) {
  const out: Record<number, { total: number; days: number; avg: number }> = {};
  for (let i = 1; i <= 7; i++) out[i] = { total: 0, days: 0, avg: 0 };
  for (const [d, v] of Object.entries(daily)) {
    const slot = out[isoWeekday(d)]!;
    slot.total += v;
    slot.days++;
  }
  for (const k of Object.keys(out)) out[Number(k)]!.avg = out[Number(k)]!.days ? out[Number(k)]!.total / out[Number(k)]!.days : 0;
  return out;
}

export interface GoalStats {
  days: number;
  reached: number;
  rate: number | null;
  /** Consecutive goal days ending today (or yesterday if today is not finished yet). */
  current: number;
  longest: number;
}

export function goalStats(daily: Record<DateStr, number>, goalSec: number, today: DateStr): GoalStats {
  const days = Object.keys(daily).filter((d) => d <= today).sort();
  let reached = 0;
  let run = 0;
  let longest = 0;
  for (const d of days) {
    if (daily[d]! >= goalSec) {
      reached++;
      run++;
      longest = Math.max(longest, run);
    } else if (d !== today) run = 0;
    // today below goal: still in progress, neither extends nor breaks the run
  }
  return { days: days.length, reached, rate: days.length ? reached / days.length : null, current: run, longest };
}

export interface Delta {
  abs: number;
  /** Relative change; null when the previous value is 0 or missing. */
  pct: number | null;
}

export function delta(cur: number | null, prev: number | null): Delta | null {
  if (cur == null || prev == null) return null;
  return { abs: cur - prev, pct: prev === 0 ? null : (cur - prev) / prev };
}

// ---------- habits ----------

export interface AnalyticsHabit {
  id: string;
  name: string;
  def: HabitDef;
  logs: HabitLog[];
}

/** Per day across all fixed-day habits: how many were due and how many done. */
export function habitsDaily(habits: AnalyticsHabit[], r: DateRange, today: DateStr): Record<DateStr, { done: number; due: number }> {
  const out: Record<DateStr, { done: number; due: number }> = {};
  for (const d of eachDay(r.from, r.to)) out[d] = { done: 0, due: 0 };
  for (const h of habits) {
    if (isFlexible(h.def.rule)) continue; // no fixed days; covered by period-based rates
    const cells = dayCells(h.def, h.logs, r.from, r.to, today);
    for (const [d, c] of Object.entries(cells) as [DateStr, DayCell][]) {
      if (c === "done") {
        out[d]!.done++;
        out[d]!.due++;
      } else if (c === "missed") out[d]!.due++;
    }
  }
  return out;
}

export interface HabitRow {
  id: string;
  name: string;
  done: number;
  missed: number;
  rate: number | null;
  prevRate: number | null;
  current: number;
  longest: number;
  unit: "day" | "week" | "month";
  excused: number;
}

export function habitOverview(habits: AnalyticsHabit[], r: DateRange, prev: DateRange, today: DateStr): HabitRow[] {
  const rows = habits.map((h) => {
    const c = completionRate(h.def, h.logs, r.from, r.to, today);
    const p = completionRate(h.def, h.logs, prev.from, prev.to, today);
    const s = computeStreaks(h.def, h.logs, r.to < today ? r.to : today);
    const excused = h.logs.filter((l) => l.status === "excused" && l.date >= r.from && l.date <= r.to).length;
    return { id: h.id, name: h.name, done: c.done, missed: c.missed, rate: c.rate, prevRate: p.rate, current: s.current, longest: s.longest, unit: c.unit, excused };
  });
  return rows.sort((a, b) => (b.rate ?? -1) - (a.rate ?? -1) || b.done - a.done);
}

export interface FocusHabitInsight {
  n: number;
  /** Pearson correlation between daily focus seconds and daily habit completion rate. */
  r: number | null;
  threshold: number;
  highDays: number;
  lowDays: number;
  avgHigh: number | null;
  avgLow: number | null;
}

/**
 * Do habits get done more on high-focus days? Needs at least `minDays` days with something due.
 * This is a correlation only; it says nothing about cause.
 */
export function correlateFocusHabits(
  focus: Record<DateStr, number>,
  habits: Record<DateStr, { done: number; due: number }>,
  thresholdSec: number,
  minDays = 14,
): FocusHabitInsight | null {
  const xs: number[] = [];
  const ys: number[] = [];
  for (const [d, h] of Object.entries(habits)) {
    if (h.due === 0 || !(d in focus)) continue;
    xs.push(focus[d]!);
    ys.push(h.done / h.due);
  }
  const n = xs.length;
  if (n < minDays) return null;
  const mean = (a: number[]) => a.reduce((s, v) => s + v, 0) / a.length;
  const mx = mean(xs);
  const my = mean(ys);
  let sxy = 0, sxx = 0, syy = 0;
  for (let i = 0; i < n; i++) {
    sxy += (xs[i]! - mx) * (ys[i]! - my);
    sxx += (xs[i]! - mx) ** 2;
    syy += (ys[i]! - my) ** 2;
  }
  const r = sxx === 0 || syy === 0 ? null : sxy / Math.sqrt(sxx * syy);
  const hi = ys.filter((_, i) => xs[i]! >= thresholdSec);
  const lo = ys.filter((_, i) => xs[i]! < thresholdSec);
  return {
    n, r, threshold: thresholdSec, highDays: hi.length, lowDays: lo.length,
    avgHigh: hi.length >= 3 ? mean(hi) : null,
    avgLow: lo.length >= 3 ? mean(lo) : null,
  };
}

// ---------- export ----------

export type CsvValue = string | number | boolean | null | undefined;

/** RFC 4180 CSV. Text cells that could be run as formulas by spreadsheets are neutralized. */
export function toCsv<T extends Record<string, CsvValue>>(columns: (keyof T & string)[], rows: T[]): string {
  const cell = (v: CsvValue): string => {
    if (v == null) return "";
    let s = String(v);
    if (typeof v === "string" && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [columns.join(","), ...rows.map((r) => columns.map((c) => cell(r[c])).join(","))].join("\r\n");
}
