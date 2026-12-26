import { type MetricResult, toCsv } from "@focusdeck/core";
import { db } from "./db";

export function download(name: string, mime: string, content: string | Blob) {
  const url = URL.createObjectURL(typeof content === "string" ? new Blob([content], { type: `${mime};charset=utf-8` }) : content);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const stamp = () => new Date().toISOString().slice(0, 10);
const iso = (ms: unknown) => (typeof ms === "number" ? new Date(ms).toISOString() : "");
const live = <T extends { deletedAt?: unknown }>(rows: T[]) => rows.filter((r) => r.deletedAt == null);

export async function exportSessionsCsv() {
  const rows = live(await db.sessions.toArray()).sort((a, b) => (a.startedAt as number) - (b.startedAt as number));
  download(`kairos-sessions-${stamp()}.csv`, "text/csv", "﻿" + toCsv(
    ["started_at", "ended_at", "type", "status", "planned_sec", "actual_sec", "label", "task_id", "project_id"],
    rows.map((r) => ({
      started_at: iso(r.startedAt), ended_at: iso(r.endedAt), type: r.type as string, status: r.status as string,
      planned_sec: r.plannedSec as number, actual_sec: r.actualSec as number, label: r.label as string | null,
      task_id: r.taskId as string | null, project_id: r.projectId as string | null,
    })),
  ));
}

export async function exportHabitLogsCsv() {
  const [logs, habits] = await Promise.all([db.habit_logs.toArray(), db.habits.toArray()]);
  const names = new Map(habits.map((h) => [h.id, h.name as string]));
  download(`kairos-habit-logs-${stamp()}.csv`, "text/csv", "﻿" + toCsv(
    ["date", "habit", "status", "value", "excuse_tag", "excuse_reason"],
    live(logs).sort((a, b) => ((a.date as string) < (b.date as string) ? -1 : 1)).map((r) => ({
      date: r.date as string, habit: names.get(r.habitId as string) ?? "", status: r.status as string,
      value: r.value as number | null, excuse_tag: r.excuseTag as string | null, excuse_reason: r.excuseReason as string | null,
    })),
  ));
}

export async function exportTasksCsv() {
  const rows = live(await db.tasks.toArray());
  download(`kairos-tasks-${stamp()}.csv`, "text/csv", "﻿" + toCsv(
    ["title", "status", "priority", "due_date", "est_pomodoros", "created_at", "completed_at"],
    rows.map((r) => ({
      title: r.title as string, status: r.status as string, priority: r.priority as number, due_date: r.dueDate as string | null,
      est_pomodoros: r.estPomodoros as number | null, created_at: iso(r.createdAt), completed_at: iso(r.completedAt),
    })),
  ));
}

export function exportMetricsCsv(rangeLabel: string, results: (MetricResult & { label: string })[]) {
  download(`kairos-metrics-${stamp()}.csv`, "text/csv", "﻿" + toCsv(
    ["metric_id", "metric", "range", "value", "previous_value", "change_pct", "unit"],
    results.map((m) => ({
      metric_id: m.id, metric: m.label, range: rangeLabel, value: m.value, previous_value: m.previous,
      change_pct: m.delta?.pct != null ? Math.round(m.delta.pct * 1000) / 10 : null, unit: m.unit,
    })),
  ));
}

/** Full backup of everything on this device (deleted records excluded). */
export async function exportAllJson() {
  const [projects, tasks, sessions, notes, habits, habitLogs, settings, mindmaps, mindNodes] = await Promise.all([
    db.projects.toArray(), db.tasks.toArray(), db.sessions.toArray(), db.notes.toArray(), db.habits.toArray(), db.habit_logs.toArray(), db.settings.toArray(),
    db.mindmaps.toArray(), db.mind_nodes.toArray(),
  ]);
  const data = { app: "kairos", version: 1, exportedAt: new Date().toISOString(), projects: live(projects), tasks: live(tasks), sessions: live(sessions), notes: live(notes), habits: live(habits), habitLogs: live(habitLogs), settings: live(settings), mindmaps: live(mindmaps), mindNodes: live(mindNodes) };
  download(`kairos-backup-${stamp()}.json`, "application/json", JSON.stringify(data, null, 2));
}
