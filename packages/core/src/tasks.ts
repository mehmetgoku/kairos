import { type DateStr, addDays, isoWeekday, parts } from "./dates";
import { type FrequencyRule, isFlexible, isScheduledDay } from "./frequency";

export type Priority = 0 | 1 | 2 | 3; // none, low, medium, high

export interface Task {
  id: string;
  title: string;
  status: "todo" | "done";
  priority: Priority;
  projectId: string | null;
  parentId: string | null;
  dueDate: DateStr | null;
  estPomodoros: number | null;
  tags: string[];
  /** Fixed-day rule: completing the task creates the next occurrence. */
  recurrence: FrequencyRule | null;
  completedAt: number | null;
  createdAt: number;
}

export type TaskView = "today" | "upcoming" | "inbox" | "done";

/**
 * Next occurrence of a recurrence rule strictly after `after`.
 * `anchor` is the series start (matters for "every N days").
 */
export function nextOccurrence(rule: FrequencyRule, after: DateStr, anchor: DateStr): DateStr | null {
  if (isFlexible(rule)) return null; // "X per week" has no fixed due date
  const s = { startDate: anchor };
  for (let i = 1; i <= 366 * 5; i++) {
    const d = addDays(after, i);
    if (isScheduledDay(rule, d, s)) return d;
  }
  return null;
}

/** Recurrence presets the UI offers, derived from the task's due date. */
export function presetRule(kind: "daily" | "weekdays" | "weekly" | "monthly", due: DateStr): FrequencyRule {
  switch (kind) {
    case "daily":
      return { type: "daily" };
    case "weekdays":
      return { type: "weekdays", days: [1, 2, 3, 4, 5] };
    case "weekly":
      return { type: "weekdays", days: [isoWeekday(due)] };
    case "monthly":
      return { type: "monthly_day", day: parts(due).d };
  }
}

export interface CompleteResult {
  patch: { status: "done"; completedAt: number };
  /** Fields for the next instance of a recurring task, or null. */
  spawn: Pick<Task, "title" | "priority" | "projectId" | "parentId" | "estPomodoros" | "tags" | "recurrence"> & {
    status: "todo";
    dueDate: DateStr;
    completedAt: null;
  } | null;
}

export function completeTask(task: Task, now: number, today: DateStr): CompleteResult {
  const patch = { status: "done" as const, completedAt: now };
  if (!task.recurrence) return { patch, spawn: null };
  // Next date is after both the due date and today, so finishing late never creates an overdue copy.
  const base = task.dueDate && task.dueDate > today ? task.dueDate : today;
  const due = nextOccurrence(task.recurrence, base, task.dueDate ?? today);
  if (!due) return { patch, spawn: null };
  return {
    patch,
    spawn: {
      title: task.title,
      priority: task.priority,
      projectId: task.projectId,
      parentId: task.parentId,
      estPomodoros: task.estPomodoros,
      tags: task.tags,
      recurrence: task.recurrence,
      status: "todo",
      dueDate: due,
      completedAt: null,
    },
  };
}

export function inView(task: Task, view: TaskView, today: DateStr): boolean {
  if (view === "done") return task.status === "done";
  if (task.status === "done") return false;
  switch (view) {
    case "today":
      return task.dueDate != null && task.dueDate <= today; // includes overdue
    case "upcoming":
      return task.dueDate != null && task.dueDate > today;
    case "inbox":
      return task.dueDate == null;
  }
}

export function isOverdue(task: Task, today: DateStr): boolean {
  return task.status === "todo" && task.dueDate != null && task.dueDate < today;
}

/** Priority (high first), then due date (earliest first, none last), then creation order. */
export function compareTasks(a: Task, b: Task): number {
  if (a.status !== b.status) return a.status === "todo" ? -1 : 1;
  if (a.priority !== b.priority) return b.priority - a.priority;
  if (a.dueDate !== b.dueDate) {
    if (a.dueDate == null) return 1;
    if (b.dueDate == null) return -1;
    return a.dueDate < b.dueDate ? -1 : 1;
  }
  return a.createdAt - b.createdAt;
}

export function countByView(tasks: Task[], today: DateStr): Record<TaskView, number> {
  const out: Record<TaskView, number> = { today: 0, upcoming: 0, inbox: 0, done: 0 };
  for (const t of tasks) for (const v of Object.keys(out) as TaskView[]) if (inView(t, v, today)) out[v]++;
  return out;
}

/** Completed focus sessions per task, for "3/5 pomodoros". */
export function pomodorosByTask(sessions: { taskId?: string | null; type: string; status: string }[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const s of sessions) {
    if (s.type === "focus" && s.status === "completed" && s.taskId) out[s.taskId] = (out[s.taskId] ?? 0) + 1;
  }
  return out;
}

/**
 * Estimate accuracy: actual / estimated pomodoros across finished tasks.
 * Tasks with no tracked pomodoro at all are skipped (the timer was probably not used for them).
 * null when there is no data.
 */
export function estimateAccuracy(tasks: Task[], done: Record<string, number>): number | null {
  let est = 0;
  let act = 0;
  for (const t of tasks) {
    if (t.status !== "done" || !t.estPomodoros || !(done[t.id]! > 0)) continue;
    est += t.estPomodoros;
    act += done[t.id]!;
  }
  return est === 0 ? null : act / est;
}
