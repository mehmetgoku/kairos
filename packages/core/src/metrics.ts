import { type AnalyticsHabit, type AnalyticsOptions, type DateRange, dailyFocus, delta, goalStats, sessionDay, type Delta } from "./analytics";
import { type DateStr, addDays, dayOf } from "./dates";
import { type FocusSession, focusTotals } from "./focus";
import { completionRate, computeStreaks } from "./habits";
import { type Task, estimateAccuracy, pomodorosByTask } from "./tasks";

/** Everything the metrics are computed from. One snapshot, so every screen and export agrees. */
export interface Dataset {
  sessions: (FocusSession & { taskId?: string | null })[];
  tasks: Task[];
  habits: AnalyticsHabit[];
  opts: AnalyticsOptions & { dailyGoalSec: number; today: DateStr };
}

export type MetricUnit = "seconds" | "count" | "ratio";

export interface MetricDef {
  id: string;
  unit: MetricUnit;
  group: "focus" | "tasks" | "habits";
  /** Used to color deltas (up is good or bad). */
  higherIsBetter: boolean;
  compute: (ds: Dataset, r: DateRange) => number | null;
}

const inRange = (d: DateStr, r: DateRange) => d >= r.from && d <= r.to;

function focusIn(ds: Dataset, r: DateRange) {
  return ds.sessions.filter((s) => inRange(sessionDay(s, ds.opts), r));
}

/** True when at least one habit already existed by the end of the range (otherwise there is nothing to measure). */
const habitsExistBy = (ds: Dataset, r: DateRange) => ds.habits.some((h) => h.def.startDate <= r.to);

const habitTotals = (ds: Dataset, r: DateRange) => {
  let done = 0;
  let missed = 0;
  for (const h of ds.habits) {
    const c = completionRate(h.def, h.logs, r.from, r.to, ds.opts.today);
    done += c.done;
    missed += c.missed;
  }
  return { done, missed };
};

/**
 * The single definition of every number the app shows or exports.
 * Add a metric here and it appears in cards, comparisons and CSV export.
 */
export const METRICS: MetricDef[] = [
  { id: "focus.total", unit: "seconds", group: "focus", higherIsBetter: true, compute: (ds, r) => focusTotals(focusIn(ds, r), ds.opts).totalSec },
  { id: "focus.sessions", unit: "count", group: "focus", higherIsBetter: true, compute: (ds, r) => focusTotals(focusIn(ds, r), ds.opts).sessions },
  { id: "focus.avg_session", unit: "seconds", group: "focus", higherIsBetter: true, compute: (ds, r) => focusTotals(focusIn(ds, r), ds.opts).avgSessionSec },
  { id: "focus.completion_rate", unit: "ratio", group: "focus", higherIsBetter: true, compute: (ds, r) => focusTotals(focusIn(ds, r), ds.opts).completionRate },
  { id: "focus.deep_sessions", unit: "count", group: "focus", higherIsBetter: true, compute: (ds, r) => focusTotals(focusIn(ds, r), ds.opts).deepSessions },
  {
    id: "focus.active_days", unit: "count", group: "focus", higherIsBetter: true,
    compute: (ds, r) => Object.values(dailyFocus(ds.sessions, r, ds.opts)).filter((v) => v > 0).length,
  },
  {
    id: "focus.goal_hit_rate", unit: "ratio", group: "focus", higherIsBetter: true,
    compute: (ds, r) => goalStats(dailyFocus(ds.sessions, r, ds.opts), ds.opts.dailyGoalSec, ds.opts.today).rate,
  },
  {
    id: "focus.goal_streak", unit: "count", group: "focus", higherIsBetter: true,
    compute: (ds, r) => {
      const end = r.to < ds.opts.today ? r.to : ds.opts.today;
      return goalStats(dailyFocus(ds.sessions, { from: addDays(end, -365), to: end }, ds.opts), ds.opts.dailyGoalSec, end).current;
    },
  },
  {
    id: "tasks.completed", unit: "count", group: "tasks", higherIsBetter: true,
    compute: (ds, r) => ds.tasks.filter((t) => t.status === "done" && t.completedAt != null && inRange(dayOf(t.completedAt, ds.opts.tzOffsetMin, ds.opts.dayStartHour), r)).length,
  },
  {
    id: "tasks.estimate_accuracy", unit: "ratio", group: "tasks", higherIsBetter: false,
    compute: (ds, r) => {
      const done = ds.tasks.filter((t) => t.status === "done" && t.completedAt != null && inRange(dayOf(t.completedAt, ds.opts.tzOffsetMin, ds.opts.dayStartHour), r));
      return estimateAccuracy(done, pomodorosByTask(ds.sessions.map((s) => ({ taskId: s.taskId, type: s.type, status: s.status }))));
    },
  },
  {
    id: "habits.completion_rate", unit: "ratio", group: "habits", higherIsBetter: true,
    compute: (ds, r) => {
      const t = habitTotals(ds, r);
      return t.done + t.missed === 0 ? null : t.done / (t.done + t.missed);
    },
  },
  { id: "habits.checkins", unit: "count", group: "habits", higherIsBetter: true, compute: (ds, r) => (habitsExistBy(ds, r) ? habitTotals(ds, r).done : null) },
  { id: "habits.missed", unit: "count", group: "habits", higherIsBetter: false, compute: (ds, r) => (habitsExistBy(ds, r) ? habitTotals(ds, r).missed : null) },
  {
    id: "habits.tolerance_used", unit: "count", group: "habits", higherIsBetter: false,
    compute: (ds, r) => (habitsExistBy(ds, r) ? ds.habits.reduce((n, h) => n + h.logs.filter((l) => l.status === "excused" && inRange(l.date, r)).length, 0) : null),
  },
  {
    id: "habits.best_streak", unit: "count", group: "habits", higherIsBetter: true,
    compute: (ds, r) => {
      const end = r.to < ds.opts.today ? r.to : ds.opts.today;
      return habitsExistBy(ds, r) ? Math.max(...ds.habits.map((h) => computeStreaks(h.def, h.logs, end).current)) : null;
    },
  },
];

export const metricById = (id: string) => METRICS.find((m) => m.id === id);

export interface MetricResult {
  id: string;
  unit: MetricUnit;
  value: number | null;
  previous: number | null;
  delta: Delta | null;
  higherIsBetter: boolean;
}

export function computeMetrics(ds: Dataset, range: DateRange, prev: DateRange, ids?: string[]): MetricResult[] {
  return METRICS.filter((m) => !ids || ids.includes(m.id)).map((m) => {
    const value = m.compute(ds, range);
    const previous = m.compute(ds, prev);
    return { id: m.id, unit: m.unit, value, previous, delta: delta(value, previous), higherIsBetter: m.higherIsBetter };
  });
}
