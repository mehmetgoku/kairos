import { type DateStr, dayOf, hourOf } from "./dates";

export interface FocusSession {
  startedAt: number; // unix ms
  plannedSec: number;
  actualSec: number;
  type: "focus" | "short" | "long";
  status: "completed" | "cancelled";
  projectId?: string | null;
  taskId?: string | null;
}

export interface FocusOptions {
  tzOffsetMin: number; // minutes east of UTC
  dayStartHour?: number;
  /** Sessions at least this long count as "deep focus". Default 45 min. */
  deepSec?: number;
}

const focusOnly = (s: FocusSession) => s.type === "focus";

export function focusTotals(sessions: FocusSession[], o: FocusOptions) {
  const f = sessions.filter(focusOnly);
  const done = f.filter((s) => s.status === "completed");
  const totalSec = f.reduce((a, s) => a + s.actualSec, 0);
  const deepSec = o.deepSec ?? 45 * 60;
  return {
    totalSec,
    sessions: f.length,
    completed: done.length,
    cancelled: f.length - done.length,
    completionRate: f.length ? done.length / f.length : null,
    avgSessionSec: f.length ? totalSec / f.length : null,
    deepSessions: f.filter((s) => s.actualSec >= deepSec).length,
  };
}

export function focusByDay(sessions: FocusSession[], o: FocusOptions): Record<DateStr, number> {
  const out: Record<DateStr, number> = {};
  for (const s of sessions.filter(focusOnly)) {
    const d = dayOf(s.startedAt, o.tzOffsetMin, o.dayStartHour ?? 0);
    out[d] = (out[d] ?? 0) + s.actualSec;
  }
  return out;
}

/** Seconds of focus per local hour (0-23), to find the most productive hours. */
export function focusByHour(sessions: FocusSession[], o: FocusOptions): number[] {
  const out = new Array<number>(24).fill(0);
  for (const s of sessions.filter(focusOnly)) out[hourOf(s.startedAt, o.tzOffsetMin)]! += s.actualSec;
  return out;
}

export function focusByProject(sessions: FocusSession[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const s of sessions.filter(focusOnly)) {
    const k = s.projectId ?? "none";
    out[k] = (out[k] ?? 0) + s.actualSec;
  }
  return out;
}

/** Consecutive days (ending today, or yesterday if today is empty) reaching the daily goal. */
export function focusGoalStreak(byDay: Record<DateStr, number>, goalSec: number, today: DateStr, prev: (d: DateStr) => DateStr) {
  let d = (byDay[today] ?? 0) >= goalSec ? today : prev(today);
  let n = 0;
  while ((byDay[d] ?? 0) >= goalSec) {
    n++;
    d = prev(d);
  }
  return n;
}
