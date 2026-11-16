import { describe, expect, it } from "vitest";
import {
  type HabitDef,
  type HabitLog,
  completionRate,
  computeStreaks,
  excuseBreakdown,
  isScheduledDay,
  occurrencesBetween,
  validateRule,
  weekdayBreakdown,
  dayOf,
  focusByDay,
  focusByHour,
  focusTotals,
  type FocusSession,
} from "./index";

const S = { startDate: "2026-01-01" };
const done = (...dates: string[]): HabitLog[] => dates.map((date) => ({ date, status: "done" }));

describe("frequency rules", () => {
  it("first Monday of the month", () => {
    const r = { type: "monthly_nth_weekday", nth: 1, weekday: 1 } as const;
    expect(occurrencesBetween(r, "2026-11-01", "2026-12-31", S)).toEqual(["2026-11-02", "2026-12-07"]);
  });
  it("last Friday of the month", () => {
    const r = { type: "monthly_nth_weekday", nth: -1, weekday: 5 } as const;
    expect(occurrencesBetween(r, "2026-11-01", "2026-12-31", S)).toEqual(["2026-11-27", "2026-12-25"]);
  });
  it("2nd Tuesday", () => {
    const r = { type: "monthly_nth_weekday", nth: 2, weekday: 2 } as const;
    expect(occurrencesBetween(r, "2026-11-01", "2026-11-30", S)).toEqual(["2026-11-10"]);
  });
  it("monthly day clamps to month length (31st in February)", () => {
    const r = { type: "monthly_day", day: 31 } as const;
    expect(occurrencesBetween(r, "2026-02-01", "2026-03-31", S)).toEqual(["2026-02-28", "2026-03-31"]);
  });
  it("yearly Feb 29 falls on Feb 28 in non-leap years", () => {
    const r = { type: "yearly", month: 2, day: 29 } as const;
    expect(isScheduledDay(r, "2027-02-28", S)).toBe(true);
    expect(isScheduledDay(r, "2028-02-29", S)).toBe(true);
    expect(isScheduledDay(r, "2028-02-28", S)).toBe(false);
  });
  it("every N days anchors on start date", () => {
    const r = { type: "every_n_days", n: 3 } as const;
    expect(occurrencesBetween(r, "2026-01-01", "2026-01-10", S)).toEqual(["2026-01-01", "2026-01-04", "2026-01-07", "2026-01-10"]);
  });
  it("weekdays and bounds", () => {
    const r = { type: "weekdays", days: [1, 3, 5] } as const;
    expect(occurrencesBetween(r, "2026-11-16", "2026-11-22", S)).toEqual(["2026-11-16", "2026-11-18", "2026-11-20"]);
    expect(isScheduledDay(r, "2026-11-16", { startDate: "2026-11-17" })).toBe(false);
    expect(isScheduledDay(r, "2026-11-18", { startDate: "2026-01-01", endDate: "2026-11-17" })).toBe(false);
  });
  it("validates", () => {
    expect(validateRule({ type: "weekdays", days: [] })).not.toBeNull();
    expect(validateRule({ type: "x_per_week", count: 3 })).toBeNull();
  });
});

describe("daily streaks", () => {
  const def: HabitDef = { rule: { type: "daily" }, startDate: "2026-11-10" };
  it("counts current and longest; pending today does not break", () => {
    const logs = done("2026-11-10", "2026-11-11", "2026-11-12", /* 13 missed */ "2026-11-14", "2026-11-15");
    const r = computeStreaks(def, logs, "2026-11-16");
    expect(r.current).toBe(2);
    expect(r.longest).toBe(3);
    expect(r.totalDone).toBe(5);
  });
  it("a missed yesterday breaks the streak", () => {
    const r = computeStreaks(def, done("2026-11-10", "2026-11-11", "2026-11-12", "2026-11-13", "2026-11-14"), "2026-11-16");
    expect(r.current).toBe(0);
    expect(r.longest).toBe(5);
  });
  it("today done extends the streak", () => {
    const r = computeStreaks(def, done("2026-11-14", "2026-11-15", "2026-11-16"), "2026-11-16");
    expect(r.current).toBe(3);
  });
});

describe("tolerance", () => {
  const def: HabitDef = {
    rule: { type: "daily" },
    startDate: "2026-11-01",
    tolerance: { quota: 1, period: "month" },
  };
  const logs: HabitLog[] = [
    ...done("2026-11-01", "2026-11-02"),
    { date: "2026-11-03", status: "excused", excuseTag: "illness", excuseReason: "flu" },
    ...done("2026-11-04", "2026-11-05"),
  ];
  it("excused day keeps the streak alive but is not counted as done", () => {
    const r = computeStreaks(def, logs, "2026-11-05");
    expect(r.current).toBe(4);
    expect(r.longest).toBe(4);
  });
  it("strict streak treats it as a break", () => {
    const r = computeStreaks(def, logs, "2026-11-05");
    expect(r.strictCurrent).toBe(2);
    expect(r.strictLongest).toBe(2);
  });
  it("beyond the quota the day counts as missed", () => {
    const more: HabitLog[] = [...logs, { date: "2026-11-06", status: "excused", excuseTag: "travel" }, ...done("2026-11-07")];
    const r = computeStreaks(def, more, "2026-11-07");
    expect(r.current).toBe(1);
  });
  it("no tolerance configured => excused counts as missed", () => {
    const r = computeStreaks({ ...def, tolerance: null }, logs, "2026-11-05");
    expect(r.current).toBe(2);
  });
  it("breakdown by tag", () => {
    expect(excuseBreakdown([...logs, { date: "2026-11-09", status: "excused", excuseTag: "illness" }])).toEqual({ illness: 2 });
  });
});

describe("skipped, paused, numeric", () => {
  it("skipped is neutral", () => {
    const def: HabitDef = { rule: { type: "daily" }, startDate: "2026-11-01" };
    const logs: HabitLog[] = [...done("2026-11-01"), { date: "2026-11-02", status: "skipped" }, ...done("2026-11-03")];
    expect(computeStreaks(def, logs, "2026-11-03").current).toBe(2);
  });
  it("paused range never breaks the streak", () => {
    const def: HabitDef = { rule: { type: "daily" }, startDate: "2026-11-01", pausedRanges: [{ from: "2026-11-03", to: "2026-11-06" }] };
    const r = computeStreaks(def, done("2026-11-01", "2026-11-02", "2026-11-07"), "2026-11-07");
    expect(r.current).toBe(3);
  });
  it("numeric below target is missed", () => {
    const def: HabitDef = { rule: { type: "daily" }, startDate: "2026-11-01", target: 8 };
    const logs: HabitLog[] = [
      { date: "2026-11-01", status: "done", value: 8 },
      { date: "2026-11-02", status: "done", value: 5 },
      { date: "2026-11-03", status: "done", value: 9 },
    ];
    const r = computeStreaks(def, logs, "2026-11-03");
    expect(r.current).toBe(1);
    expect(r.longest).toBe(1);
  });
});

describe("flexible habits", () => {
  it("3 per week: streak counts weeks", () => {
    const def: HabitDef = { rule: { type: "x_per_week", count: 3 }, startDate: "2026-11-02" }; // Mon
    const logs = done(
      "2026-11-02", "2026-11-04", "2026-11-06", // week 1 met
      "2026-11-09", "2026-11-10", // week 2 only 2 => failed
      "2026-11-16", "2026-11-17", "2026-11-18", // week 3 (current) met
    );
    const r = computeStreaks(def, logs, "2026-11-18");
    expect(r.unit).toBe("week");
    expect(r.current).toBe(1);
    expect(r.longest).toBe(1);
  });
  it("current unfinished week does not break the streak", () => {
    const def: HabitDef = { rule: { type: "x_per_week", count: 3 }, startDate: "2026-11-02" };
    const logs = done("2026-11-02", "2026-11-03", "2026-11-04", "2026-11-09", "2026-11-10", "2026-11-11", "2026-11-16");
    const r = computeStreaks(def, logs, "2026-11-17");
    expect(r.current).toBe(2);
  });
  it("2 per month", () => {
    const def: HabitDef = { rule: { type: "x_per_month", count: 2 }, startDate: "2026-09-01" };
    const logs = done("2026-09-03", "2026-09-20", "2026-10-05", "2026-10-06", "2026-11-01");
    const r = computeStreaks(def, logs, "2026-11-16");
    expect(r.unit).toBe("month");
    expect(r.current).toBe(2);
  });
});

describe("completion rate & breakdown", () => {
  const def: HabitDef = { rule: { type: "weekdays", days: [1, 3] }, startDate: "2026-11-02" };
  const logs: HabitLog[] = [
    ...done("2026-11-02", "2026-11-04", "2026-11-09"), // 11-11 missed
    { date: "2026-11-16", status: "skipped" },
  ];
  it("rate excludes skipped and pending", () => {
    const r = completionRate(def, logs, "2026-11-01", "2026-11-30", "2026-11-18");
    expect(r).toMatchObject({ done: 3, missed: 1, skipped: 1, rate: 0.75, unit: "day" });
  });
  it("null rate when nothing to measure", () => {
    expect(completionRate(def, [], "2026-10-01", "2026-10-31", "2026-11-18").rate).toBeNull();
  });
  it("weekday pattern", () => {
    const b = weekdayBreakdown(def, logs, "2026-11-01", "2026-11-30", "2026-11-18");
    expect(b[1]).toEqual({ done: 2, missed: 0 });
    expect(b[3]).toEqual({ done: 1, missed: 1 });
  });
});

describe("focus metrics", () => {
  const tz = 180; // Istanbul
  const t = (iso: string) => Date.parse(iso);
  const s = (iso: string, sec: number, status: "completed" | "cancelled" = "completed"): FocusSession => ({
    startedAt: t(iso), plannedSec: 1500, actualSec: sec, type: "focus", status,
  });
  const sessions = [s("2026-11-16T07:00:00Z", 1500), s("2026-11-16T08:00:00Z", 2800), s("2026-11-16T09:00:00Z", 600, "cancelled"),
    { ...s("2026-11-16T10:00:00Z", 300), type: "short" as const }];
  it("totals ignore breaks", () => {
    const r = focusTotals(sessions, { tzOffsetMin: tz });
    expect(r).toMatchObject({ totalSec: 4900, sessions: 3, completed: 2, cancelled: 1, deepSessions: 1 });
    expect(r.completionRate).toBeCloseTo(2 / 3);
  });
  it("buckets by local day with day-start offset", () => {
    expect(dayOf(t("2026-11-16T22:30:00Z"), tz)).toBe("2026-11-17");
    expect(dayOf(t("2026-11-16T22:30:00Z"), tz, 3)).toBe("2026-11-16"); // 01:30 local counts as the previous day
    expect(focusByDay(sessions, { tzOffsetMin: tz })).toEqual({ "2026-11-16": 4900 });
  });
  it("by hour uses local time", () => {
    const h = focusByHour(sessions, { tzOffsetMin: tz });
    expect(h[10]).toBe(1500);
    expect(h[11]).toBe(2800);
  });
});

import { dayCells, periodProgress } from "./index";

describe("dayCells / periodProgress", () => {
  const def: HabitDef = { rule: { type: "weekdays", days: [1, 3] }, startDate: "2026-11-02", tolerance: { quota: 1, period: "month" } };
  it("maps each day to a display state", () => {
    const logs: HabitLog[] = [
      { date: "2026-11-02", status: "done" },
      { date: "2026-11-04", status: "excused", excuseTag: "illness" },
      { date: "2026-11-09", status: "skipped" },
      { date: "2026-11-18", status: "done" },
    ];
    const c = dayCells(def, logs, "2026-11-01", "2026-11-19", "2026-11-18");
    expect(c["2026-11-01"]).toBe("off"); // before start
    expect(c["2026-11-02"]).toBe("done");
    expect(c["2026-11-03"]).toBe("off"); // not scheduled
    expect(c["2026-11-04"]).toBe("excused");
    expect(c["2026-11-09"]).toBe("skipped");
    expect(c["2026-11-11"]).toBe("missed"); // scheduled, no log, past
    expect(c["2026-11-16"]).toBe("missed");
    expect(c["2026-11-18"]).toBe("done"); // today, logged
    expect(c["2026-11-19"]).toBe("off"); // future
  });
  it("today is pending until logged", () => {
    expect(dayCells(def, [], "2026-11-18", "2026-11-18", "2026-11-18")["2026-11-18"]).toBe("pending");
  });
  it("flexible progress counts done days in the current week", () => {
    const d: HabitDef = { rule: { type: "x_per_week", count: 3 }, startDate: "2026-11-02" };
    const p = periodProgress(d, [{ date: "2026-11-16", status: "done" }, { date: "2026-11-17", status: "done" }, { date: "2026-11-10", status: "done" }], "2026-11-18");
    expect(p).toMatchObject({ count: 2, target: 3, start: "2026-11-16", end: "2026-11-22" });
    expect(periodProgress(def, [], "2026-11-18")).toBeNull();
  });
});
