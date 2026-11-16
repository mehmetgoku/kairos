import { liveQuery } from "dexie";
import { db } from "../data/db";
import { repo } from "../data/index-repo";

/**
 * "Your day ends at HH:MM" (default 00:00). Activity before that time counts toward the previous day.
 * Stored in the synced settings table so every device slices days the same way, and mirrored to
 * localStorage so synchronous code (todayStr) can read it.
 */
const CACHE = "focusdeck.dayEndMin";
const ROW = "prefs";
export const MAX_DAY_END_MIN = 12 * 60; // up to noon; later boundaries would make day labels ambiguous

const clamp = (m: number) => (Number.isFinite(m) ? Math.min(MAX_DAY_END_MIN, Math.max(0, Math.round(m))) : 0);

export function getDayEndMinutes(): number {
  const raw = localStorage.getItem(CACHE);
  return raw == null ? 0 : clamp(Number(raw));
}

/** The engine takes the boundary as fractional hours. */
export const getDayStartHour = () => getDayEndMinutes() / 60;

export function formatHm(min: number): string {
  return `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
}

export function parseHm(s: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(s);
  if (!m) return null;
  const min = Number(m[1]) * 60 + Number(m[2]);
  return Number(m[2]) < 60 && min <= MAX_DAY_END_MIN ? min : null;
}

/** For live queries: derive the boundary from the row they just read (never races the cache). */
export function dayStartFromRow(row: Record<string, unknown> | undefined): number {
  const v = (row?.value as { dayEndMin?: number } | undefined)?.dayEndMin;
  return typeof v === "number" ? clamp(v) / 60 : 0;
}

const listeners = new Set<() => void>();
export const onPrefsChange = (l: () => void) => (listeners.add(l), () => listeners.delete(l));

export async function setDayEndMinutes(min: number): Promise<void> {
  const v = clamp(min);
  localStorage.setItem(CACHE, String(v));
  listeners.forEach((l) => l());
  const row = await db.settings.get(ROW);
  if (row) await repo.update("settings", ROW, { value: { ...(row.value as object), dayEndMin: v } });
  else await repo.create("settings", { id: ROW, value: { dayEndMin: v } });
}

// Keep the cache in step with the database (covers changes arriving from other devices via sync).
if (typeof indexedDB !== "undefined" && typeof localStorage !== "undefined") {
  liveQuery(() => db.settings.get(ROW)).subscribe({
    next: (row) => {
      const v = (row?.value as { dayEndMin?: number } | undefined)?.dayEndMin;
      if (typeof v === "number" && String(clamp(v)) !== localStorage.getItem(CACHE)) {
        localStorage.setItem(CACHE, String(clamp(v)));
        listeners.forEach((l) => l());
      }
    },
    error: () => undefined,
  });
}
