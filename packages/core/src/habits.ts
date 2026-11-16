import {
  type DateStr,
  addDays,
  daysInMonth,
  isoWeekday,
  monthKey,
  parts,
  weekStart,
} from "./dates";
import {
  type FlexibleRule,
  type FrequencyRule,
  isFlexible,
  isScheduledDay,
  occurrencesBetween,
} from "./frequency";

export type LogStatus = "done" | "skipped" | "excused" | "missed";

export interface HabitLog {
  date: DateStr;
  status: LogStatus;
  value?: number | null; // numeric habits
  excuseTag?: string | null;
  excuseReason?: string | null;
}

export interface HabitDef {
  rule: FrequencyRule;
  startDate: DateStr;
  endDate?: DateStr | null;
  /** Numeric habits: a "done" log only counts when value >= target. */
  target?: number | null;
  /** Tolerance days: at most `quota` excused days per period keep the streak alive. */
  tolerance?: { quota: number; period: "week" | "month" } | null;
  /** Vacation mode: occurrences inside these ranges are ignored (streak is not broken). */
  pausedRanges?: { from: DateStr; to: DateStr }[];
  /** 1 = Monday (default) ... 7 = Sunday. */
  weekStart?: number;
}

export type Effective = "done" | "skipped" | "excused" | "missed";

/**
 * Turns raw logs into effective per-day outcomes:
 * - numeric "done" below target => missed
 * - "excused" beyond the tolerance quota (or with no tolerance configured) => missed
 * - strict mode: every "excused" => missed (used for the "no tolerance" streak)
 */
export function resolveLogs(def: HabitDef, logs: HabitLog[], strict = false): Map<DateStr, Effective> {
  const out = new Map<DateStr, Effective>();
  const used = new Map<string, number>();
  const sorted = [...logs].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  for (const l of sorted) {
    let eff: Effective;
    if (l.status === "done") {
      eff = def.target != null && (l.value ?? 0) < def.target ? "missed" : "done";
    } else if (l.status === "excused") {
      const tol = def.tolerance;
      if (strict || !tol) eff = "missed";
      else {
        const key = tol.period === "week" ? weekStart(l.date, def.weekStart ?? 1) : monthKey(l.date);
        const n = (used.get(key) ?? 0) + 1;
        used.set(key, n);
        eff = n <= tol.quota ? "excused" : "missed";
      }
    } else {
      eff = l.status;
    }
    out.set(l.date, eff);
  }
  return out;
}

function isPaused(def: HabitDef, d: DateStr): boolean {
  return (def.pausedRanges ?? []).some((r) => d >= r.from && d <= r.to);
}

function clampEnd(def: HabitDef, today: DateStr): DateStr {
  return def.endDate && def.endDate < today ? def.endDate : today;
}

// ---------- flexible (x per week / month) periods ----------

export interface Period {
  start: DateStr;
  end: DateStr;
}

export function periodOf(rule: FlexibleRule, d: DateStr, wkStart = 1): Period {
  if (rule.type === "x_per_week") {
    const s = weekStart(d, wkStart);
    return { start: s, end: addDays(s, 6) };
  }
  const p = parts(d);
  return { start: `${monthKey(d)}-01`, end: `${monthKey(d)}-${String(daysInMonth(p.y, p.m)).padStart(2, "0")}` };
}

export function periodsBetween(rule: FlexibleRule, from: DateStr, to: DateStr, wkStart = 1): Period[] {
  const out: Period[] = [];
  let p = periodOf(rule, from, wkStart);
  while (p.start <= to) {
    out.push(p);
    p = periodOf(rule, addDays(p.end, 1), wkStart);
  }
  return out;
}

type PeriodOutcome = "met" | "failed" | "pending" | "paused";

function periodOutcomes(def: HabitDef, eff: Map<DateStr, Effective>, today: DateStr) {
  const rule = def.rule as FlexibleRule;
  const last = clampEnd(def, today);
  const out: { period: Period; count: number; outcome: PeriodOutcome }[] = [];
  for (const period of periodsBetween(rule, def.startDate, last, def.weekStart ?? 1)) {
    let count = 0;
    let anyActive = false;
    for (let d = period.start; d <= period.end; d = addDays(d, 1)) {
      if (!isPaused(def, d) && d >= def.startDate) anyActive = true;
      const e = eff.get(d);
      if (e === "done" || e === "excused") count++;
    }
    let outcome: PeriodOutcome;
    if (!anyActive) outcome = "paused";
    else if (count >= rule.count) outcome = "met";
    else if (period.end < today) outcome = "failed";
    else outcome = "pending";
    out.push({ period, count, outcome });
  }
  return out;
}

// ---------- streaks ----------

export interface StreakResult {
  unit: "day" | "week" | "month";
  current: number;
  longest: number;
  /** Same computation with tolerance disabled: every excused day breaks the streak. */
  strictCurrent: number;
  strictLongest: number;
  totalDone: number;
}

function runStats(outcomes: ("hit" | "miss" | "neutral")[]): { current: number; longest: number } {
  let run = 0;
  let longest = 0;
  for (const o of outcomes) {
    if (o === "hit") {
      run++;
      longest = Math.max(longest, run);
    } else if (o === "miss") run = 0;
  }
  return { current: run, longest };
}

function outcomesFor(def: HabitDef, logs: HabitLog[], today: DateStr, strict: boolean) {
  const eff = resolveLogs(def, logs, strict);
  const list: ("hit" | "miss" | "neutral")[] = [];
  let totalDone = 0;
  if (isFlexible(def.rule)) {
    for (const p of periodOutcomes(def, eff, today)) {
      if (p.outcome === "met") list.push("hit");
      else if (p.outcome === "failed") list.push("miss");
      else list.push("neutral");
    }
    for (const e of eff.values()) if (e === "done") totalDone++;
  } else {
    const days = occurrencesBetween(def.rule, def.startDate, clampEnd(def, today), def);
    for (const d of days) {
      if (isPaused(def, d)) continue;
      const e = eff.get(d);
      if (e === "done") {
        list.push("hit");
        totalDone++;
      } else if (e === "missed") list.push("miss");
      else if (e === undefined) list.push(d === today ? "neutral" : "miss"); // today is still pending
      else list.push("neutral"); // skipped / excused
    }
  }
  return { ...runStats(list), totalDone };
}

export function computeStreaks(def: HabitDef, logs: HabitLog[], today: DateStr): StreakResult {
  const normal = outcomesFor(def, logs, today, false);
  const strict = outcomesFor(def, logs, today, true);
  return {
    unit: def.rule.type === "x_per_week" ? "week" : def.rule.type === "x_per_month" ? "month" : "day",
    current: normal.current,
    longest: normal.longest,
    strictCurrent: strict.current,
    strictLongest: strict.longest,
    totalDone: normal.totalDone,
  };
}

// ---------- completion & breakdowns ----------

export interface CompletionRate {
  done: number;
  missed: number;
  skipped: number;
  excused: number;
  /** done / (done + missed); null when there is nothing to measure. Skipped/excused are neutral. */
  rate: number | null;
  /** For flexible habits the counts above are periods (weeks/months), otherwise days. */
  unit: "day" | "week" | "month";
}

export function completionRate(def: HabitDef, logs: HabitLog[], from: DateStr, to: DateStr, today: DateStr): CompletionRate {
  const eff = resolveLogs(def, logs);
  const r: CompletionRate = { done: 0, missed: 0, skipped: 0, excused: 0, rate: null, unit: "day" };
  const lo = from < def.startDate ? def.startDate : from;
  const hi = [to, today, def.endDate ?? to].reduce((a, b) => (a < b ? a : b));
  if (isFlexible(def.rule)) {
    r.unit = def.rule.type === "x_per_week" ? "week" : "month";
    for (const p of periodOutcomes(def, eff, today)) {
      if (p.period.end < lo || p.period.start > hi) continue;
      if (p.outcome === "met") r.done++;
      else if (p.outcome === "failed") r.missed++;
    }
  } else {
    for (const d of occurrencesBetween(def.rule, lo, hi, def)) {
      if (isPaused(def, d)) continue;
      const e = eff.get(d);
      if (e === "done") r.done++;
      else if (e === "skipped") r.skipped++;
      else if (e === "excused") r.excused++;
      else if (e === "missed" || (e === undefined && d < today)) r.missed++;
    }
  }
  const denom = r.done + r.missed;
  r.rate = denom === 0 ? null : r.done / denom;
  return r;
}

/** Success per ISO weekday (fixed-day habits only). Key 1 = Monday ... 7 = Sunday. */
export function weekdayBreakdown(def: HabitDef, logs: HabitLog[], from: DateStr, to: DateStr, today: DateStr) {
  const out: Record<number, { done: number; missed: number }> = {};
  for (let i = 1; i <= 7; i++) out[i] = { done: 0, missed: 0 };
  if (isFlexible(def.rule)) return out;
  const eff = resolveLogs(def, logs);
  const lo = from < def.startDate ? def.startDate : from;
  const hi = [to, today, def.endDate ?? to].reduce((a, b) => (a < b ? a : b));
  for (const d of occurrencesBetween(def.rule, lo, hi, def)) {
    if (isPaused(def, d)) continue;
    const e = eff.get(d);
    const slot = out[isoWeekday(d)]!;
    if (e === "done") slot.done++;
    else if (e === "missed" || (e === undefined && d < today)) slot.missed++;
  }
  return out;
}

/** How many tolerance days were used, grouped by tag (e.g. illness / travel). */
export function excuseBreakdown(logs: HabitLog[], from?: DateStr, to?: DateStr): Record<string, number> {
  const out: Record<string, number> = {};
  for (const l of logs) {
    if (l.status !== "excused") continue;
    if (from && l.date < from) continue;
    if (to && l.date > to) continue;
    const tag = l.excuseTag ?? "other";
    out[tag] = (out[tag] ?? 0) + 1;
  }
  return out;
}

export { isScheduledDay };

// ---------- per-day cells (heatmaps, strips) ----------

export type DayCell = "done" | "excused" | "skipped" | "missed" | "pending" | "off";

/**
 * Status of every day in [from, to] for display:
 * "off" = not scheduled / before start / after end / paused / in the future.
 * Flexible habits (x per week/month) have no fixed days, so only logged days show.
 */
export function dayCells(def: HabitDef, logs: HabitLog[], from: DateStr, to: DateStr, today: DateStr): Record<DateStr, DayCell> {
  const eff = resolveLogs(def, logs);
  const out: Record<DateStr, DayCell> = {};
  const flexible = isFlexible(def.rule);
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const e = eff.get(d);
    if (d > today || d < def.startDate || (def.endDate && d > def.endDate) || isPaused(def, d)) {
      out[d] = e === "done" ? "done" : "off";
      continue;
    }
    if (e === "done" || e === "excused" || e === "skipped") out[d] = e;
    else if (flexible) out[d] = e === "missed" ? "missed" : "off";
    else if (!isScheduledDay(def.rule, d, def)) out[d] = "off";
    else if (e === "missed") out[d] = "missed";
    else out[d] = d === today ? "pending" : "missed";
  }
  return out;
}

/** Progress inside the current week/month for flexible habits ("2 of 3 this week"). */
export function periodProgress(def: HabitDef, logs: HabitLog[], today: DateStr): { count: number; target: number; start: DateStr; end: DateStr } | null {
  if (!isFlexible(def.rule)) return null;
  const eff = resolveLogs(def, logs);
  const p = periodOf(def.rule, today, def.weekStart ?? 1);
  let count = 0;
  for (let d = p.start; d <= p.end; d = addDays(d, 1)) {
    const e = eff.get(d);
    if (e === "done" || e === "excused") count++;
  }
  return { count, target: def.rule.count, start: p.start, end: p.end };
}
