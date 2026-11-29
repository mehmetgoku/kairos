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
import { Icon } from "../components/Icon";
import { Stepper } from "../components/Stepper";
import { timer } from "../data";
import { useNotes } from "../data/notes";
import { DateField } from "../components/DateField";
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
  /** null = not chosen yet: the date then follows the tab you are on (Today tab → due today). */
  const [dueChoice, setDueChoice] = useState<string | null>(null);
  const [dueBad, setDueBad] = useState(false);
  const [est, setEst] = useState<number | null>(null);
  const [repeat, setRepeat] = useState<Repeat>("none");
  const [project, setProject] = useState("");
  const [newProject, setNewProject] = useState("");
  const [subFor, setSubFor] = useState<string | null>(null);
  const [subTitle, setSubTitle] = useState("");

  const today = todayStr();
  const due = dueChoice ?? (view === "today" ? today : "");
  const all = tasks ?? [];
  const scoped = all.filter((x) => projectFilter === "all" || x.projectId === projectFilter);
  const counts = countByView(scoped.filter((x) => !x.parentId), today);
  const top = scoped.filter((x) => !x.parentId && inView(x, view, today)).sort(compareTasks);
  const childrenOf = (id: string) => all.filter((x) => x.parentId === id).sort(compareTasks);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    // a half-typed date is reported next to the field instead of being silently dropped
    const dateEl = (e.currentTarget as HTMLFormElement).querySelector<HTMLInputElement>("input[type=date]");
    if (dateEl?.validity.badInput) return setDueBad(true);
    if (!title.trim() || dueBad) return;
    const dueDate = due || (repeat !== "none" ? today : null);
    await addTask({
      title,
      priority,
      dueDate,
      projectId: project || null,
      estPomodoros: est,
      recurrence: repeat !== "none" && dueDate ? presetRule(repeat, dueDate) : null,
    });
    setTitle("");
    setEst(null);
    setRepeat("none");
    setDueChoice(null);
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
      <li className={`task prio-${task.priority} ${child ? "child" : ""} ${task.status === "done" ? "is-done" : ""}`}>
        <input type="checkbox" checked={task.status === "done"} onChange={() => void toggleTask(task)} aria-label={t("tasks.complete")} />
        <div className="task-main">
          <span className="task-title">{task.title}</span>
          <span className="badges">
            {task.priority > 0 && <span className={`badge prio${task.priority}`}>{t(`tasks.priority.${task.priority}`)}</span>}
            {task.dueDate && <span className={isOverdue(task, today) ? "badge overdue" : "badge"}><Icon name="calendar" size={12} />{task.dueDate === today ? t("tasks.todayLabel") : task.dueDate}</span>}
            {task.recurrence && <span className="badge" title={t("tasks.repeat")}><Icon name="habits" size={12} />{t("tasks.repeat")}</span>}
            {p && <span className="badge" style={{ borderColor: p.color, color: p.color }}><Icon name="folder" size={12} />{p.name}</span>}
            {(task.estPomodoros != null || done > 0) && (
              <span className="badge" title={t("tasks.estimate")}><Icon name="pomodoro" size={12} />{done}{task.estPomodoros != null ? ` / ${task.estPomodoros}` : ""}</span>
            )}
          </span>
        </div>
        <div className="task-actions">
          <button className="icon" title={t("tasks.notes")} onClick={() => nav(`/notes?task=${task.id}`)}><Icon name="note" size={18} />{noteCount(task.id) > 0 && <span className="count">{noteCount(task.id)}</span>}</button>
          {task.status === "todo" && (
            <button className="icon" title={t("tasks.focus")} onClick={() => focusOn(task)}><Icon name="play" size={18} /></button>
          )}
          {!child && task.status === "todo" && (
            <button className="icon" title={t("tasks.addSubtask")} onClick={() => setSubFor(subFor === task.id ? null : task.id)}><Icon name="plus" size={18} /></button>
          )}
          <button className="icon danger-hover" title={t("tasks.delete")} onClick={() => void deleteTask(task.id)}><Icon name="trash" size={18} /></button>
        </div>
      </li>
    );
  }

  return (
    <section>
      <h1>{t("nav.tasks")}</h1>

      <form className="card add-task" onSubmit={submit}>
        <div className="title-row">
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={t("tasks.newPlaceholder")} maxLength={200} aria-label={t("tasks.newPlaceholder")} />
          <button className="btn primary" type="submit"><Icon name="plus" size={18} />{t("tasks.add")}</button>
        </div>
        <div className="form-grid">
          <div className="fld span2">
            <span className="fld-l">{t("tasks.priorityLabel")}</span>
            <div className="seg" role="radiogroup" aria-label={t("tasks.priorityLabel")}>
              {([0, 1, 2, 3] as Priority[]).map((p) => (
                <button key={p} type="button" role="radio" aria-checked={priority === p} className={`p${p} ${priority === p ? "on" : ""}`} onClick={() => setPriority(p)}>
                  {p > 0 && <i className="dot" />}{p === 0 ? t("tasks.priorityNone") : t(`tasks.priority.${p}`)}
                </button>
              ))}
            </div>
          </div>
          <div className="fld">
            <span className="fld-l">{t("tasks.due")}</span>
            <DateField value={due} onChange={setDueChoice} today={today} incomplete={dueBad} onIncomplete={setDueBad} />
          </div>
          <div className="fld">
            <span className="fld-l">{t("tasks.estimate")}</span>
            <Stepper value={est} onChange={setEst} min={1} max={30} label={t("tasks.estimate")} emptyLabel={t("tasks.estimateNone")} unit={<Icon name="pomodoro" size={14} />} />
            <span className="fld-hint">{t("tasks.estimateHint")}</span>
          </div>
          <label className="fld">
            <span className="fld-l">{t("tasks.repeat")}</span>
            <select value={repeat} onChange={(e) => setRepeat(e.target.value as Repeat)}>
              {(["none", "daily", "weekdays", "weekly", "monthly"] as Repeat[]).map((r) => <option key={r} value={r}>{t(`tasks.repeatOpt.${r}`)}</option>)}
            </select>
          </label>
          <label className="fld">
            <span className="fld-l">{t("tasks.project")}</span>
            <select value={project} onChange={(e) => setProject(e.target.value)}>
              <option value="">{t("tasks.noProject")}</option>
              {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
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
