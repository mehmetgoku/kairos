import { useLiveQuery } from "dexie-react-hooks";
import { type Dataset, type HabitLog, type LogStatus, dayOf } from "@focusdeck/core";
import { dayStartFromRow } from "../lib/prefs";
import { db } from "./db";
import { latestPerDay, toDef, type Habit } from "./habits";
import { timer } from "./pomodoro";
import { toTask, tzOffsetMin } from "./tasks";

export interface AnalyticsData {
  ds: Dataset;
  projects: Record<string, string>;
  habitNames: Record<string, string>;
}

/** One consistent snapshot of everything analytics needs, rebuilt whenever local data changes. */
export function useAnalyticsData(): AnalyticsData | undefined {
  return useLiveQuery(async () => {
    const live = <T extends { deletedAt?: unknown }>(rows: T[]) => rows.filter((r) => r.deletedAt == null);
    const [sessions, tasks, habits, logs, projects] = await Promise.all([
      db.sessions.toArray(), db.tasks.toArray(), db.habits.toArray(), db.habit_logs.toArray(), db.projects.toArray(),
    ]);
    const logsBy = new Map<string, HabitLog[]>();
    for (const r of latestPerDay(live(logs))) {
      const l: HabitLog = {
        date: r.date as string, status: r.status as LogStatus, value: (r.value as number | null) ?? null,
        excuseTag: (r.excuseTag as string | null) ?? null, excuseReason: (r.excuseReason as string | null) ?? null,
      };
      const k = r.habitId as string;
      (logsBy.get(k) ?? logsBy.set(k, []).get(k)!).push(l);
    }
    const dayStartHour = dayStartFromRow(await db.settings.get("prefs")); // also subscribes this query to the setting
    const goalMin = timer.getSnapshot().cfg.dailyGoalMin;
    const hs = live(habits).filter((h) => !h.archived).map((r) => ({
      id: r.id, name: (r.name as string) ?? "",
      def: toDef({
        id: r.id, name: r.name as string, icon: "", color: "", rule: r.rule as Habit["rule"], startDate: r.startDate as string,
        endDate: (r.endDate as string | null) ?? null, target: (r.target as number | null) ?? null, unit: "",
        toleranceQuota: (r.toleranceQuota as number) ?? 0, tolerancePeriod: ((r.tolerancePeriod as "week" | "month") ?? "month"),
        pausedRanges: (r.pausedRanges as Habit["pausedRanges"]) ?? [], archived: false, createdAt: r.createdAt as number,
      }),
      logs: logsBy.get(r.id) ?? [],
    }));
    const ds: Dataset = {
      sessions: live(sessions).map((r) => ({
        startedAt: r.startedAt as number, plannedSec: r.plannedSec as number, actualSec: r.actualSec as number,
        type: r.type as "focus" | "short" | "long", status: r.status as "completed" | "cancelled",
        projectId: (r.projectId as string | null) ?? null, taskId: (r.taskId as string | null) ?? null,
      })),
      tasks: live(tasks).map(toTask),
      habits: hs,
      opts: { tzOffsetMin: tzOffsetMin(), dayStartHour, dailyGoalSec: goalMin * 60, today: dayOf(Date.now(), tzOffsetMin(), dayStartHour) },
    };
    return {
      ds,
      projects: Object.fromEntries(live(projects).map((p) => [p.id, p.name as string])),
      habitNames: Object.fromEntries(hs.map((h) => [h.id, h.name])),
    };
  }, []);
}
