import { useLiveQuery } from "dexie-react-hooks";
import { type Priority, type Task, completeTask, dayOf } from "@focusdeck/core";
import { getDayStartHour } from "../lib/prefs";
import { db } from "./db";
import { repo } from "./index-repo";

export interface Project {
  id: string;
  name: string;
  color: string;
}

export const tzOffsetMin = () => -new Date().getTimezoneOffset();
export const todayStr = () => dayOf(Date.now(), tzOffsetMin(), getDayStartHour());

export function toTask(r: Record<string, unknown>): Task {
  return {
    id: r.id as string,
    title: (r.title as string) ?? "",
    status: (r.status as Task["status"]) ?? "todo",
    priority: ((r.priority as number) ?? 0) as Priority,
    projectId: (r.projectId as string | null) ?? null,
    parentId: (r.parentId as string | null) ?? null,
    dueDate: (r.dueDate as string | null) ?? null,
    estPomodoros: (r.estPomodoros as number | null) ?? null,
    tags: (r.tags as string[]) ?? [],
    recurrence: (r.recurrence as Task["recurrence"]) ?? null,
    completedAt: (r.completedAt as number | null) ?? null,
    createdAt: r.createdAt as number,
  };
}

export function useTasks(): Task[] | undefined {
  return useLiveQuery(async () => (await db.tasks.filter((r) => r.deletedAt == null).toArray()).map(toTask), []);
}

export function useProjects(): Project[] | undefined {
  return useLiveQuery(
    async () =>
      (await db.projects.filter((r) => r.deletedAt == null && !r.archived).toArray()).map((r) => ({
        id: r.id,
        name: r.name as string,
        color: (r.color as string) ?? "#f97316",
      })),
    [],
  );
}

export type NewTask = Partial<Omit<Task, "id" | "createdAt" | "completedAt" | "status">> & { title: string };

export function addTask(t: NewTask) {
  return repo.create("tasks", {
    title: t.title.trim(),
    status: "todo",
    priority: t.priority ?? 0,
    projectId: t.projectId ?? null,
    parentId: t.parentId ?? null,
    dueDate: t.dueDate ?? null,
    estPomodoros: t.estPomodoros ?? null,
    tags: t.tags ?? [],
    recurrence: t.recurrence ?? null,
    completedAt: null,
  });
}

export async function toggleTask(task: Task) {
  if (task.status === "done") {
    await repo.update("tasks", task.id, { status: "todo", completedAt: null });
    return;
  }
  const r = completeTask(task, Date.now(), todayStr());
  await repo.update("tasks", task.id, r.patch);
  if (r.spawn) await repo.create("tasks", r.spawn);
}

export const deleteTask = (id: string) => repo.remove("tasks", id);
export const addProject = (name: string, color: string) => repo.create("projects", { name: name.trim(), color, archived: false });

export async function allSessions() {
  return (await db.sessions.filter((r) => r.deletedAt == null).toArray()).map((r) => ({
    taskId: (r.taskId as string | null) ?? null,
    type: r.type as string,
    status: r.status as string,
  }));
}
