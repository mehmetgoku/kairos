import { describe, expect, it } from "vitest";
import {
  type AnalyticsHabit, type Dataset, type FocusSession, type Task,
  METRICS, autoGranularity, bucketSeries, computeMetrics, correlateFocusHabits, dailyFocus, delta, goalStats,
  habitOverview, habitsDaily, presetRange, previousRange, rangeDays, toCsv, weekdayTotals,
} from "./index";

const O = { tzOffsetMin: 0, dayStartHour: 0 };
const TODAY = "2026-11-18"; // Wednesday
const at = (day: string, hour = 10) => Date.parse(`${day}T${String(hour).padStart(2, "0")}:00:00Z`);
const fs = (day: string, min: number, extra: Partial<FocusSession> = {}): FocusSession => ({
  startedAt: at(day), plannedSec: 1500, actualSec: min * 60, type: "focus", status: "completed", ...extra,
});

describe("ranges", () => {
  it("presets", () => {
    expect(presetRange("week", TODAY)).toEqual({ from: "2026-11-16", to: TODAY });
    expect(presetRange("month", TODAY)).toEqual({ from: "2026-11-01", to: TODAY });
    expect(presetRange("year", TODAY)).toEqual({ from: "2026-01-01", to: TODAY });
    expect(presetRange("7d", TODAY)).toEqual({ from: "2026-11-12", to: TODAY });
    expect(rangeDays(presetRange("30d", TODAY))).toBe(30);
  });
  it("previous period aligns like-for-like", () => {
    expect(previousRange("week", presetRange("week", TODAY))).toEqual({ from: "2026-11-09", to: "2026-11-11" }); // Mon-Wed last week
    expect(previousRange("month", presetRange("month", TODAY))).toEqual({ from: "2026-10-01", to: "2026-10-18" });
    expect(previousRange("30d", presetRange("30d", TODAY))).toEqual({ from: "2026-09-20", to: "2026-10-19" });
    expect(previousRange("year", presetRange("year", TODAY))).toEqual({ from: "2025-01-01", to: "2025-11-18" });
  });
  it("month comparison clamps to the shorter previous month", () => {
    expect(previousRange("month", { from: "2026-03-01", to: "2026-03-31" })).toEqual({ from: "2026-02-01", to: "2026-02-28" });
  });
  it("granularity grows with range", () => {
    expect(autoGranularity(presetRange("30d", TODAY))).toBe("day");
    expect(autoGranularity(presetRange("90d", TODAY))).toBe("week");
    expect(autoGranularity({ from: "2025-01-01", to: "2026-01-01" })).toBe("month");
  });
});

describe("focus series", () => {
  const sessions = [fs("2026-11-16", 25), fs("2026-11-16", 50), fs("2026-11-18", 30), fs("2026-11-10", 20), { ...fs("2026-11-17", 5), type: "short" as const }];
  const r = { from: "2026-11-09", to: TODAY };
  it("zero-fills and ignores breaks", () => {
    const d = dailyFocus(sessions, r, O);
    expect(Object.keys(d)).toHaveLength(10);
    expect(d["2026-11-16"]).toBe(75 * 60);
    expect(d["2026-11-17"]).toBe(0);
  });
  it("buckets by week and month", () => {
    const d = dailyFocus(sessions, r, O);
    expect(bucketSeries(d, "week").map((b) => [b.start, b.value / 60])).toEqual([["2026-11-09", 20], ["2026-11-16", 105]]);
    expect(bucketSeries(d, "month")).toHaveLength(1);
  });
  it("weekday averages", () => {
    const w = weekdayTotals(dailyFocus(sessions, r, O));
    expect(w[1]!.total / 60).toBe(75); // Monday 16th
    expect(w[1]!.days).toBe(2); // two Mondays in range (9th, 16th)
    expect(w[1]!.avg / 60).toBe(37.5);
  });
  it("sessions late at night honor the day-start offset", () => {
    const late = [{ ...fs("2026-11-17", 25), startedAt: Date.parse("2026-11-18T01:30:00Z") }];
    expect(dailyFocus(late, { from: "2026-11-17", to: "2026-11-18" }, { tzOffsetMin: 0, dayStartHour: 3 })["2026-11-17"]).toBe(1500);
  });
});

describe("goals & deltas", () => {
  it("streak ignores an unfinished today", () => {
    const daily = { "2026-11-14": 3600, "2026-11-15": 3600, "2026-11-16": 600, "2026-11-17": 3600, "2026-11-18": 100 };
    const g = goalStats(daily, 1800, TODAY);
    expect(g).toMatchObject({ days: 5, reached: 3, longest: 2, current: 1 });
    expect(g.rate).toBeCloseTo(0.6);
  });
  it("today reaching the goal extends the streak", () => {
    expect(goalStats({ "2026-11-17": 3600, "2026-11-18": 3600 }, 1800, TODAY).current).toBe(2);
  });
  it("delta handles zero and missing", () => {
    expect(delta(150, 100)).toEqual({ abs: 50, pct: 0.5 });
    expect(delta(5, 0)).toEqual({ abs: 5, pct: null });
    expect(delta(null, 3)).toBeNull();
  });
});

describe("habit analytics", () => {
  const daily: AnalyticsHabit = {
    id: "h1", name: "Meditate", def: { rule: { type: "daily" }, startDate: "2026-11-01" },
    logs: ["2026-11-10", "2026-11-11", "2026-11-12", "2026-11-14", "2026-11-15", "2026-11-16", "2026-11-17"].map((date) => ({ date, status: "done" as const })),
  };
  const flex: AnalyticsHabit = {
    id: "h2", name: "Gym", def: { rule: { type: "x_per_week", count: 2 }, startDate: "2026-11-01" },
    logs: ["2026-11-02", "2026-11-04", "2026-11-09"].map((date) => ({ date, status: "done" as const })),
  };
  it("daily aggregation skips flexible habits", () => {
    const d = habitsDaily([daily, flex], { from: "2026-11-10", to: "2026-11-14" }, TODAY);
    expect(d["2026-11-13"]).toEqual({ done: 0, due: 1 });
    expect(d["2026-11-14"]).toEqual({ done: 1, due: 1 });
  });
  it("overview ranks by rate and compares with the previous range", () => {
    const rows = habitOverview([daily, flex], { from: "2026-11-10", to: "2026-11-17" }, { from: "2026-11-02", to: "2026-11-09" }, TODAY);
    expect(rows[0]!.id).toBe("h1");
    expect(rows[0]).toMatchObject({ done: 7, missed: 1, current: 4 });
    expect(rows[0]!.rate).toBeCloseTo(7 / 8);
    expect(rows[0]!.prevRate).toBe(0); // nothing logged Nov 2-9, all missed
  });
});

describe("focus x habits insight", () => {
  const days = Array.from({ length: 20 }, (_, i) => `2026-10-${String(i + 1).padStart(2, "0")}`);
  it("needs enough days", () => {
    expect(correlateFocusHabits({ "2026-10-01": 1 }, { "2026-10-01": { done: 1, due: 1 } }, 1800)).toBeNull();
  });
  it("detects a strong positive relationship and splits by threshold", () => {
    const focus: Record<string, number> = {};
    const habits: Record<string, { done: number; due: number }> = {};
    days.forEach((d, i) => { const hi = i % 2 === 0; focus[d] = hi ? 3600 : 0; habits[d] = { done: hi ? 4 : 1, due: 4 }; });
    const r = correlateFocusHabits(focus, habits, 1800)!;
    expect(r.n).toBe(20);
    expect(r.r).toBeCloseTo(1, 5);
    expect(r.avgHigh).toBe(1);
    expect(r.avgLow).toBe(0.25);
  });
  it("no variance gives r = null instead of NaN", () => {
    const focus: Record<string, number> = {}; const habits: Record<string, { done: number; due: number }> = {};
    days.forEach((d) => { focus[d] = 1000; habits[d] = { done: 1, due: 2 }; });
    expect(correlateFocusHabits(focus, habits, 500)!.r).toBeNull();
  });
});

describe("metrics registry", () => {
  const task = (id: string, o: Partial<Task>): Task => ({ id, title: id, status: "done", priority: 0, projectId: null, parentId: null, dueDate: null, estPomodoros: null, tags: [], recurrence: null, completedAt: null, createdAt: 1, ...o });
  const ds: Dataset = {
    opts: { ...O, dailyGoalSec: 1800, today: TODAY },
    sessions: [
      { ...fs("2026-11-16", 25), taskId: "t1" }, { ...fs("2026-11-16", 50), taskId: "t1" },
      { ...fs("2026-11-17", 10, { status: "cancelled" }) }, { ...fs("2026-11-10", 40), taskId: "t2" },
    ],
    tasks: [
      task("t1", { estPomodoros: 2, completedAt: at("2026-11-17") }),
      task("t2", { estPomodoros: 1, completedAt: at("2026-11-10") }),
      task("t3", { status: "todo" }),
    ],
    habits: [{ id: "h", name: "Meditate", def: { rule: { type: "daily" }, startDate: "2026-11-10" }, logs: [{ date: "2026-11-16", status: "done" }, { date: "2026-11-17", status: "done" }, { date: "2026-11-11", status: "excused" }] }],
  };
  const cur = { from: "2026-11-16", to: TODAY };
  const prev = { from: "2026-11-09", to: "2026-11-15" };
  const m = Object.fromEntries(computeMetrics(ds, cur, prev).map((x) => [x.id, x]));

  it("every metric has a unique id and is computable", () => {
    expect(new Set(METRICS.map((x) => x.id)).size).toBe(METRICS.length);
    expect(Object.keys(m)).toHaveLength(METRICS.length);
  });
  it("focus numbers", () => {
    expect(m["focus.total"]).toMatchObject({ value: (25 + 50 + 10) * 60, previous: 40 * 60 });
    expect(m["focus.sessions"]!.value).toBe(3);
    expect(m["focus.completion_rate"]!.value).toBeCloseTo(2 / 3);
    expect(m["focus.deep_sessions"]!.value).toBe(1); // only the 50-min one
    expect(m["focus.active_days"]!.value).toBe(2);
    expect(m["focus.total"]!.delta!.pct).toBeCloseTo((85 - 40) / 40);
  });
  it("goal metrics use the daily goal", () => {
    expect(m["focus.goal_hit_rate"]!.value).toBeCloseTo(1 / 3); // only Nov 16 (75 min) reached 30 min; 17th 10 min, 18th 0
  });
  it("task metrics", () => {
    expect(m["tasks.completed"]!.value).toBe(1);
    expect(m["tasks.completed"]!.previous).toBe(1);
    expect(m["tasks.estimate_accuracy"]!.value).toBe(1); // t1: 2 pomodoros done / 2 estimated
  });
  it("habit metrics treat excused as neutral", () => {
    expect(m["habits.checkins"]!.value).toBe(2);
    expect(m["habits.missed"]!.value).toBe(0);
    expect(m["habits.completion_rate"]!.value).toBe(1);
    expect(m["habits.tolerance_used"]!.previous).toBe(1);
  });
  it("habit metrics are n/a (not zero) for periods before any habit existed", () => {
    const before = { from: "2026-10-01", to: "2026-10-31" }; // habit starts Nov 10
    const r = Object.fromEntries(computeMetrics(ds, cur, before).map((x) => [x.id, x]));
    for (const id of ["habits.checkins", "habits.missed", "habits.tolerance_used", "habits.best_streak", "habits.completion_rate"]) {
      expect(r[id]!.previous).toBeNull();
      expect(r[id]!.delta).toBeNull();
    }
    expect(r["habits.checkins"]!.value).toBe(2);
  });
  it("selecting ids filters", () => {
    expect(computeMetrics(ds, cur, prev, ["focus.total"])).toHaveLength(1);
  });
});

describe("csv export", () => {
  it("escapes quotes, commas and newlines", () => {
    const csv = toCsv(["a", "b"], [{ a: 'say "hi", ok', b: "line1\nline2" }]);
    expect(csv).toBe('a,b\r\n"say ""hi"", ok","line1\nline2"');
  });
  it("neutralizes spreadsheet formulas but leaves numbers alone", () => {
    const csv = toCsv(["a", "b"], [{ a: "=HYPERLINK(\"x\")", b: -5 }, { a: "+1", b: null }]);
    expect(csv.split("\r\n")[1]).toBe(`"'=HYPERLINK(""x"")",-5`);
    expect(csv.split("\r\n")[2]).toBe("'+1,");
  });
});
