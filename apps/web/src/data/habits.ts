import { useLiveQuery } from "dexie-react-hooks";
import type { FrequencyRule, HabitDef, HabitLog, LogStatus } from "@focusdeck/core";
import { db } from "./db";
import { repo } from "./index-repo";

export interface Habit {
  id: string;
  name: string;
  icon: string;
  color: string;
  rule: FrequencyRule;
  startDate: string;
  endDate: string | null;
  target: number | null; // numeric habits
  unit: string;
  toleranceQuota: number;
  tolerancePeriod: "week" | "month";
  pausedRanges: { from: string; to: string }[];
  archived: boolean;
  createdAt: number;
}

function toHabit(r: Record<string, unknown>): Habit {
  return {
    id: r.id as string,
    name: (r.name as string) ?? "",
    icon: (r.icon as string) ?? "✅",
    color: (r.color as string) ?? "#f97316",
    rule: (r.rule as FrequencyRule) ?? { type: "daily" },
    startDate: r.startDate as string,
    endDate: (r.endDate as string | null) ?? null,
    target: (r.target as number | null) ?? null,
    unit: (r.unit as string) ?? "",
    toleranceQuota: (r.toleranceQuota as number) ?? 0,
    tolerancePeriod: (r.tolerancePeriod as "week" | "month") ?? "month",
    pausedRanges: (r.pausedRanges as Habit["pausedRanges"]) ?? [],
    archived: Boolean(r.archived),
    createdAt: r.createdAt as number,
  };
}

export function toDef(h: Habit): HabitDef {
  return {
    rule: h.rule,
    startDate: h.startDate,
    endDate: h.endDate,
    target: h.target,
    tolerance: h.toleranceQuota > 0 ? { quota: h.toleranceQuota, period: h.tolerancePeriod } : null,
    pausedRanges: h.pausedRanges,
  };
}

export function useHabits(): Habit[] | undefined {
  return useLiveQuery(
    async () => (await db.habits.filter((r) => r.deletedAt == null).toArray()).map(toHabit).sort((a, b) => a.createdAt - b.createdAt),
    [],
  );
}

/** Safety net: if two rows exist for the same habit and day, the most recently updated wins. */
export function latestPerDay<T extends { habitId?: unknown; date?: unknown; updatedAt: number }>(rows: T[]): T[] {
  const best = new Map<string, T>();
  for (const r of rows) {
    const k = `${r.habitId}|${r.date}`;
    const cur = best.get(k);
    if (!cur || r.updatedAt > cur.updatedAt) best.set(k, r);
  }
  return [...best.values()];
}

export type LogRow = HabitLog & { id: string; habitId: string };

export function useHabitLogs(): Map<string, LogRow[]> | undefined {
  return useLiveQuery(async () => {
    const rows = latestPerDay(await db.habit_logs.filter((r) => r.deletedAt == null).toArray());
    const m = new Map<string, LogRow[]>();
    for (const r of rows) {
      const l: LogRow = {
        id: r.id,
        habitId: r.habitId as string,
        date: r.date as string,
        status: r.status as LogStatus,
        value: (r.value as number | null) ?? null,
        excuseTag: (r.excuseTag as string | null) ?? null,
        excuseReason: (r.excuseReason as string | null) ?? null,
      };
      (m.get(l.habitId) ?? m.set(l.habitId, []).get(l.habitId)!).push(l);
    }
    return m;
  }, []);
}

export const habitLogId = (habitId: string, date: string) => `hl_${habitId}_${date}`;

export type NewHabit = Omit<Habit, "id" | "createdAt" | "archived">;

export const addHabit = (h: NewHabit) => repo.create("habits", { ...h, archived: false });
export const updateHabit = (id: string, patch: Partial<Habit>) => repo.update("habits", id, patch as Record<string, unknown>);
export const archiveHabit = (id: string) => repo.update("habits", id, { archived: true });
export const deleteHabit = (id: string) => repo.remove("habits", id);

// Writes are queued so rapid taps on the same day can never create two rows.
let queue: Promise<unknown> = Promise.resolve();
function serial<T>(fn: () => Promise<T>): Promise<T> {
  const run = queue.then(fn, fn);
  queue = run.catch(() => undefined);
  return run;
}

/** One log per (habit, day). Reuses (and revives) an existing row so the sync log stays small. */
export const setLog = (...args: Parameters<typeof setLogNow>) => serial(() => setLogNow(...args));
export const clearLog = (habitId: string, date: string) => serial(() => clearLogNow(habitId, date));

/** Adds delta to a numeric habit's value using the stored value (not the rendered one). */
export const bumpLog = (habitId: string, date: string, delta: number) =>
  serial(async () => {
    const rows = await db.habit_logs.where("[habitId+date]").equals([habitId, date]).toArray();
    const cur = rows.find((r) => r.deletedAt == null && r.status === "done");
    const next = Math.max(0, ((cur?.value as number | null) ?? 0) + delta);
    if (next > 0) await setLogNow(habitId, date, { status: "done", value: next });
    else await clearLogNow(habitId, date);
  });

async function setLogNow(
  habitId: string,
  date: string,
  patch: { status: LogStatus; value?: number | null; excuseTag?: string | null; excuseReason?: string | null },
) {
  const existing = (await db.habit_logs.where("[habitId+date]").equals([habitId, date]).toArray())[0];
  const data = { value: null, excuseTag: null, excuseReason: null, ...patch, deletedAt: null };
  if (existing) await repo.update("habit_logs", existing.id, data);
  // Deterministic id: two devices logging the same habit+day offline merge into one record.
  else await repo.create("habit_logs", { id: habitLogId(habitId, date), habitId, date, ...data });
}

async function clearLogNow(habitId: string, date: string) {
  const rows = await db.habit_logs.where("[habitId+date]").equals([habitId, date]).toArray();
  for (const r of rows) if (r.deletedAt == null) await repo.remove("habit_logs", r.id);
}
