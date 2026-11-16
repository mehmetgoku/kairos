import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useLiveQuery } from "dexie-react-hooks";
import {
  type Priority,
  type Task,
  type TaskView,
  compareTasks,
  countByView,
  inView,
  isOverdue,
  pomodorosByTask,
  presetRule,
} from "@focusdeck/core";
import { timer } from "../data";
import { useNotes } from "../data/notes";
import { addProject, addTask, allSessions, deleteTask, todayStr, toggleTask, useProjects, useTasks } from "../data/tasks";

const VIEWS: TaskView[] = ["today", "upcoming", "inbox", "done"];
type Repeat = "none" | "daily" | "weekdays" | "weekly" | "monthly";
const COLORS = ["#f97316", "#22c55e", "#38bdf8", "#a78bfa", "#f43f5e", "#eab308"];

export function Tasks() {
  const { t } = useTranslation();
  const nav = useNavigate();
  const tasks = useTasks();
  const projects = useProjects() ?? [];
  const noteList = useNotes() ?? [];
  const noteCount = (id: string) => noteList.filter((n) => n.taskId === id).length;
  const sessions = useLiveQuery(allSessions, [], []);
  const pomos = useMemo(() => pomodorosByTask(sessions ?? []), [sessions]);

  const [view, setView] = useState<TaskView>("today");
  const [projectFilter, setProjectFilter] = useState<string | "all">("all");
  const [title, setTitle] = useState("");
  const [priority, setPriority] = useState<Priority>(0);
  const [due, setDue] = useState("");
  const [est, setEst] = useState("");
  const [repeat, setRepeat] = useState<Repeat>("none");
  const [project, setProject] = useState("");
  const [newProject, setNewProject] = useState("");
  const [subFor, setSubFor] = useState<string | null>(null);
  const [subTitle, setSubTitle] = useState("");

  const today = todayStr();
  const all = tasks ?? [];
  const scoped = all.filter((x) => projectFilter === "all" || x.projectId === projectFilter);
  const counts = countByView(scoped.filter((x) => !x.parentId), today);
  const top = scoped.filter((x) => !x.parentId && inView(x, view, today)).sort(compareTasks);
  const childrenOf = (id: string) => all.filter((x) => x.parentId === id).sort(compareTasks);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    const dueDate = due || (repeat !== "none" ? today : null);
    await addTask({
      title,
      priority,
      dueDate,
      projectId: project || null,
      estPomodoros: est ? Math.max(1, Math.round(Number(est))) : null,
      recurrence: repeat !== "none" && dueDate ? presetRule(repeat, dueDate) : null,
    });
    setTitle("");
    setEst("");
    setRepeat("none");
  }

  async function submitSub(e: React.FormEvent, parent: Task) {
    e.preventDefault();
    if (!subTitle.trim()) return;
    await addTask({ title: subTitle, parentId: parent.id, projectId: parent.projectId, dueDate: parent.dueDate });
    setSubTitle("");
    setSubFor(null);
  }

  function focusOn(task: Task) {
    void timer.setTask(task.id, task.title).then(() => nav("/"));
  }

  const projectOf = (id: string | null) => projects.find((p) => p.id === id);

  function Row({ task, child }: { task: Task; child?: boolean }) {
    const p = projectOf(task.projectId);
    const done = pomos[task.id] ?? 0;
    return (
      <li className={`task ${child ? "child" : ""} ${task.status === "done" ? "is-done" : ""}`}>
        <input type="checkbox" checked={task.status === "done"} onChange={() => void toggleTask(task)} aria-label={t("tasks.complete")} />
        <div className="task-main">
          <span className="task-title">{task.title}</span>
          <span className="badges">
            {task.priority > 0 && <span className={`badge prio${task.priority}`}>{t(`tasks.priority.${task.priority}`)}</span>}
            {task.dueDate && <span className={isOverdue(task, today) ? "badge overdue" : "badge"}>{task.dueDate === today ? t("tasks.todayLabel") : task.dueDate}</span>}
            {task.recurrence && <span className="badge">↻</span>}
            {p && <span className="badge" style={{ borderColor: p.color, color: p.color }}>{p.name}</span>}
            {(task.estPomodoros != null || done > 0) && (
              <span className="badge">🍅 {done}{task.estPomodoros != null ? `/${task.estPomodoros}` : ""}</span>
            )}
          </span>
        </div>
        <div className="task-actions">
          <button className="icon" title={t("tasks.notes")} onClick={() => nav(`/notes?task=${task.id}`)}>📝{noteCount(task.id) > 0 ? noteCount(task.id) : ""}</button>
          {task.status === "todo" && (
            <button className="icon" title={t("tasks.focus")} onClick={() => focusOn(task)}>▶</button>
          )}
          {!child && task.status === "todo" && (
            <button className="icon" title={t("tasks.addSubtask")} onClick={() => setSubFor(subFor === task.id ? null : task.id)}>＋</button>
          )}
          <button className="icon" title={t("tasks.delete")} onClick={() => void deleteTask(task.id)}>×</button>
        </div>
      </li>
    );
  }

  return (
    <section>
      <h1>{t("nav.tasks")}</h1>

      <form className="card add-task" onSubmit={submit}>
        <input className="grow" value={title} onChange={(e) => setTitle(e.target.value)} placeholder={t("tasks.newPlaceholder")} maxLength={200} />
        <div className="add-row">
          <select value={priority} onChange={(e) => setPriority(Number(e.target.value) as Priority)} aria-label={t("tasks.priorityLabel")}>
            {[0, 1, 2, 3].map((p) => <option key={p} value={p}>{p === 0 ? t("tasks.priorityLabel") : t(`tasks.priority.${p}`)}</option>)}
          </select>
          <input type="date" value={due} onChange={(e) => setDue(e.target.value)} aria-label={t("tasks.due")} />
          <input type="number" min={1} max={30} value={est} onChange={(e) => setEst(e.target.value)} placeholder="🍅" aria-label={t("tasks.estimate")} className="narrow" />
          <select value={repeat} onChange={(e) => setRepeat(e.target.value as Repeat)} aria-label={t("tasks.repeat")}>
            {(["none", "daily", "weekdays", "weekly", "monthly"] as Repeat[]).map((r) => <option key={r} value={r}>{t(`tasks.repeatOpt.${r}`)}</option>)}
          </select>
          <select value={project} onChange={(e) => setProject(e.target.value)} aria-label={t("tasks.project")}>
            <option value="">{t("tasks.noProject")}</option>
            {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          <button className="btn primary" type="submit">{t("tasks.add")}</button>
        </div>
      </form>

      <div className="chips">
        <button className={projectFilter === "all" ? "chip on" : "chip"} onClick={() => setProjectFilter("all")}>{t("tasks.allProjects")}</button>
        {projects.map((p) => (
          <button key={p.id} className={projectFilter === p.id ? "chip on" : "chip"} style={{ borderColor: p.color }} onClick={() => setProjectFilter(p.id)}>{p.name}</button>
        ))}
        <form
          className="inline"
          onSubmit={(e) => {
            e.preventDefault();
            if (newProject.trim()) void addProject(newProject, COLORS[projects.length % COLORS.length]!).then(() => setNewProject(""));
          }}
        >
          <input value={newProject} onChange={(e) => setNewProject(e.target.value)} placeholder={t("tasks.newProject")} maxLength={40} />
        </form>
      </div>

      <div className="tabs views" role="tablist">
        {VIEWS.map((v) => (
          <button key={v} role="tab" aria-selected={view === v} className={view === v ? "tab active" : "tab"} onClick={() => setView(v)}>
            {t(`tasks.view.${v}`)} <span className="count">{counts[v]}</span>
          </button>
        ))}
      </div>

      {top.length === 0 && <p className="muted">{t("tasks.empty")}</p>}
      <ul className="tasklist">
        {top.map((task) => (
          <div key={task.id}>
            <Row task={task} />
            {childrenOf(task.id).map((c) => <Row key={c.id} task={c} child />)}
            {subFor === task.id && (
              <form className="sub-form" onSubmit={(e) => void submitSub(e, task)}>
                <input autoFocus value={subTitle} onChange={(e) => setSubTitle(e.target.value)} placeholder={t("tasks.subtaskPlaceholder")} />
              </form>
            )}
          </div>
        ))}
      </ul>
    </section>
  );
}
