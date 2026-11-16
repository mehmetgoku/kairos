import { describe, expect, it } from "vitest";
import { type Task, compareTasks, completeTask, countByView, estimateAccuracy, inView, isOverdue, nextOccurrence, pomodorosByTask, presetRule, finish, start, initialState, setTask, DEFAULT_CONFIG } from "./index";

const mk = (o: Partial<Task> = {}): Task => ({
  id: "t1", title: "x", status: "todo", priority: 0, projectId: null, parentId: null, dueDate: null,
  estPomodoros: null, tags: [], recurrence: null, completedAt: null, createdAt: 1, ...o,
});
const TODAY = "2026-11-16"; // Monday

describe("recurrence", () => {
  it("next occurrence of weekdays/monthly rules", () => {
    expect(nextOccurrence({ type: "weekdays", days: [1] }, TODAY, TODAY)).toBe("2026-11-23");
    expect(nextOccurrence({ type: "monthly_day", day: 31 }, "2026-11-30", "2026-10-31")).toBe("2026-12-31");
    expect(nextOccurrence({ type: "monthly_nth_weekday", nth: 1, weekday: 1 }, TODAY, TODAY)).toBe("2026-12-07");
    expect(nextOccurrence({ type: "x_per_week", count: 3 }, TODAY, TODAY)).toBeNull();
  });
  it("presets derive from the due date", () => {
    expect(presetRule("weekly", "2026-11-18")).toEqual({ type: "weekdays", days: [3] });
    expect(presetRule("monthly", "2026-11-18")).toEqual({ type: "monthly_day", day: 18 });
  });
  it("completing a recurring task spawns the next one", () => {
    const r = completeTask(mk({ dueDate: TODAY, recurrence: { type: "daily" }, title: "water plants", priority: 2 }), 5, TODAY);
    expect(r.patch).toEqual({ status: "done", completedAt: 5 });
    expect(r.spawn).toMatchObject({ title: "water plants", dueDate: "2026-11-17", status: "todo", priority: 2 });
  });
  it("finishing an overdue recurring task does not create another overdue copy", () => {
    const r = completeTask(mk({ dueDate: "2026-11-10", recurrence: { type: "daily" } }), 5, TODAY);
    expect(r.spawn?.dueDate).toBe("2026-11-17");
  });
  it("finishing early schedules after the original due date", () => {
    const r = completeTask(mk({ dueDate: "2026-11-20", recurrence: { type: "daily" } }), 5, TODAY);
    expect(r.spawn?.dueDate).toBe("2026-11-21");
  });
  it("non-recurring spawns nothing", () => {
    expect(completeTask(mk(), 5, TODAY).spawn).toBeNull();
  });
});

describe("views and sorting", () => {
  const tasks = [
    mk({ id: "a", dueDate: "2026-11-10" }), mk({ id: "b", dueDate: TODAY }), mk({ id: "c", dueDate: "2026-11-20" }),
    mk({ id: "d" }), mk({ id: "e", status: "done", dueDate: TODAY }),
  ];
  it("today includes overdue; done excluded elsewhere", () => {
    expect(tasks.filter((t) => inView(t, "today", TODAY)).map((t) => t.id)).toEqual(["a", "b"]);
    expect(tasks.filter((t) => inView(t, "upcoming", TODAY)).map((t) => t.id)).toEqual(["c"]);
    expect(tasks.filter((t) => inView(t, "inbox", TODAY)).map((t) => t.id)).toEqual(["d"]);
    expect(tasks.filter((t) => inView(t, "done", TODAY)).map((t) => t.id)).toEqual(["e"]);
    expect(countByView(tasks, TODAY)).toEqual({ today: 2, upcoming: 1, inbox: 1, done: 1 });
  });
  it("overdue flag", () => {
    expect(isOverdue(tasks[0]!, TODAY)).toBe(true);
    expect(isOverdue(tasks[1]!, TODAY)).toBe(false);
  });
  it("sorts by priority, then due, then creation; done last", () => {
    const s = [mk({ id: "low", priority: 1 }), mk({ id: "hi-late", priority: 3, dueDate: "2026-12-01" }), mk({ id: "hi-soon", priority: 3, dueDate: "2026-11-17" }), mk({ id: "done", status: "done", priority: 3 })]
      .sort(compareTasks).map((t) => t.id);
    expect(s).toEqual(["hi-soon", "hi-late", "low", "done"]);
  });
});

describe("pomodoro links", () => {
  it("counts only completed focus sessions per task", () => {
    expect(pomodorosByTask([
      { taskId: "a", type: "focus", status: "completed" }, { taskId: "a", type: "focus", status: "cancelled" },
      { taskId: "a", type: "short", status: "completed" }, { taskId: "b", type: "focus", status: "completed" }, { taskId: null, type: "focus", status: "completed" },
    ])).toEqual({ a: 1, b: 1 });
  });
  it("estimate accuracy", () => {
    const t = [mk({ id: "a", status: "done", estPomodoros: 2 }), mk({ id: "b", status: "done", estPomodoros: 2 }), mk({ id: "c", estPomodoros: 5 })];
    expect(estimateAccuracy(t, { a: 3, b: 3 })).toBe(1.5);
    expect(estimateAccuracy([mk()], {})).toBeNull();
    // finished task with an estimate but no tracked pomodoros is ignored, not counted as 0%
    expect(estimateAccuracy([mk({ id: "z", status: "done", estPomodoros: 3 })], {})).toBeNull();
    expect(estimateAccuracy([mk({ id: "z", status: "done", estPomodoros: 3 }), mk({ id: "y", status: "done", estPomodoros: 2 })], { y: 2 })).toBe(1);
  });
  it("timer carries the task into the session record", () => {
    const s = start(setTask(initialState(DEFAULT_CONFIG), "task-9", "Write docs"), 0);
    const r = finish(s, 25 * 60_000, DEFAULT_CONFIG);
    expect(r.session).toMatchObject({ taskId: "task-9", label: "Write docs" });
    expect(r.next.taskId).toBe("task-9");
  });
});
