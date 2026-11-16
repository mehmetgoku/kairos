import { useState } from "react";
import { useTranslation } from "react-i18next";
import { addDays, computeStreaks, dayCells, isFlexible, isScheduledDay, monthKey, periodProgress, weekStart } from "@focusdeck/core";
import { HabitDetail } from "../components/HabitDetail";
import { Icon } from "../components/Icon";
import { confirmDelete } from "../lib/confirm";
import { HabitForm } from "../components/HabitForm";
import { type Habit, type LogRow, addHabit, bumpLog, clearLog, deleteHabit, setLog, toDef, updateHabit, useHabitLogs, useHabits } from "../data/habits";
import { todayStr } from "../data/tasks";
import { freqLabel } from "../lib/freq";

const TAGS = ["illness", "travel", "work", "vacation", "other"] as const;

export function Habits() {
  const { t, i18n } = useTranslation();
  const everything = useHabits() ?? [];
  const habits = everything.filter((h) => !h.archived);
  const archived = everything.filter((h) => h.archived);
  const [showArchived, setShowArchived] = useState(false);
  const allLogs = useHabitLogs();
  const today = todayStr();
  const [date, setDate] = useState(today);
  const [adding, setAdding] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [excuseFor, setExcuseFor] = useState<string | null>(null);
  const [tag, setTag] = useState<string>("illness");
  const [reason, setReason] = useState("");

  const logsOf = (id: string): LogRow[] => allLogs?.get(id) ?? [];
  const active = habits.filter((h) => h.startDate <= date && (!h.endDate || h.endDate >= date));
  const isDue = (h: Habit) => isFlexible(h.rule) || isScheduledDay(h.rule, date, toDef(h));
  const due = active.filter(isDue);
  const other = active.filter((h) => !isDue(h));
  const dateLabel = date === today ? t("habits.today") : new Intl.DateTimeFormat(i18n.language, { weekday: "long", day: "numeric", month: "long" }).format(new Date(`${date}T12:00:00`));

  function toleranceUsed(h: Habit) {
    const key = (d: string) => (h.tolerancePeriod === "week" ? weekStart(d) : monthKey(d));
    return logsOf(h.id).filter((l) => l.status === "excused" && key(l.date) === key(date) && l.date !== date).length;
  }

  async function excuse(h: Habit) {
    await setLog(h.id, date, { status: "excused", excuseTag: tag, excuseReason: reason.trim() || null });
    setExcuseFor(null);
    setReason("");
  }

  function renderRow(h: Habit) {
    const logs = logsOf(h.id);
    const def = toDef(h);
    const log = logs.find((l) => l.date === date);
    const streak = computeStreaks(def, logs, today);
    const strip = dayCells(def, logs, addDays(today, -13), today, today);
    const prog = periodProgress(def, logs, date);
    const numeric = h.target != null;
    const value = log?.value ?? 0;
    const isDone = log?.status === "done" && (!numeric || value >= (h.target ?? 0));
    const paused = h.pausedRanges.some((r) => date >= r.from && date <= r.to);

    return (
      <li key={h.id} className={`habit ${isDone ? "is-done" : ""}`} style={{ ["--hc" as string]: h.color }}>
        <div className="habit-top">
          <button className="habit-name" onClick={() => setDetailId(detailId === h.id ? null : h.id)}>
            <span className="habit-icon">{h.icon}</span>
            <span>
              <span className="task-title">{h.name}</span>
              <span className="muted small block">
                {freqLabel(h.rule, t, i18n.language)}
                {prog && ` · ${prog.count}/${prog.target} ${t(h.rule.type === "x_per_week" ? "habits.thisWeek" : "habits.thisMonth")}`}
                {paused && ` · ${t("habits.paused")}`}
              </span>
            </span>
          </button>
          <span className="streak" title={t("habits.stats.current")}><Icon name="flame" size={15} />{streak.current}</span>
        </div>

        <div className="strip" aria-hidden>
          {Object.entries(strip).map(([d, c]) => <i key={d} className={`hm ${c}`} style={c === "done" ? { background: h.color } : undefined} />)}
        </div>

        {!paused && (
          <div className="habit-controls">
            {numeric ? (
              <>
                <button className="btn sm" onClick={() => void bumpLog(h.id, date, -1)} disabled={value <= 0} aria-label="−"><Icon name="minus" size={15} /></button>
                <span className="amount"><input type="number" min={0} step="any" value={value || ""} placeholder="0"
                  onChange={(e) => { const v = Number(e.target.value); if (v > 0) void setLog(h.id, date, { status: "done", value: v }); else void clearLog(h.id, date); }} /> / {h.target} {h.unit}</span>
                <button className="btn sm" onClick={() => void bumpLog(h.id, date, 1)} aria-label="+"><Icon name="plus" size={15} /></button>
              </>
            ) : (
              <button className={isDone ? "btn sm primary" : "btn sm"} onClick={() => (isDone ? void clearLog(h.id, date) : void setLog(h.id, date, { status: "done" }))}>
                {isDone ? <><Icon name="check" size={15} />{t("habits.status.done")}</> : t("habits.markDone")}
              </button>
            )}
            {log?.status === "skipped" ? (
              <button className="btn sm" onClick={() => void clearLog(h.id, date)}>{t("habits.status.skipped")}<Icon name="x" size={13} /></button>
            ) : (
              !isDone && <button className="btn sm" onClick={() => void setLog(h.id, date, { status: "skipped" })}>{t("habits.skip")}</button>
            )}
            {log?.status === "excused" ? (
              <button className="btn sm" onClick={() => void clearLog(h.id, date)}>{t(`habits.tag.${log.excuseTag ?? "other"}`)}<Icon name="x" size={13} /></button>
            ) : (
              !isDone && h.toleranceQuota > 0 && <button className="btn sm" onClick={() => setExcuseFor(excuseFor === h.id ? null : h.id)}>{t("habits.useTolerance")}</button>
            )}
          </div>
        )}

        {excuseFor === h.id && (
          <div className="excuse card">
            <div className="row">
              <select value={tag} onChange={(e) => setTag(e.target.value)} aria-label={t("habits.reasonTag")}>
                {TAGS.map((x) => <option key={x} value={x}>{t(`habits.tag.${x}`)}</option>)}
              </select>
              <input className="grow" value={reason} onChange={(e) => setReason(e.target.value)} placeholder={t("habits.reasonPlaceholder")} maxLength={200} />
              <button className="btn sm primary" onClick={() => void excuse(h)}>{t("habits.confirm")}</button>
            </div>
            <p className={toleranceUsed(h) >= h.toleranceQuota ? "error small" : "muted small"}>
              {t("habits.toleranceUsed", { used: toleranceUsed(h), quota: h.toleranceQuota, period: t(`habits.form.per${h.tolerancePeriod === "week" ? "Week" : "Month"}`) })}
              {toleranceUsed(h) >= h.toleranceQuota && ` — ${t("habits.toleranceOver")}`}
            </p>
          </div>
        )}

        {detailId === h.id && editId !== h.id && (
          <HabitDetail habit={h} logs={logs} onClose={() => setDetailId(null)} onEdit={() => setEditId(h.id)} />
        )}
        {editId === h.id && (
          <HabitForm initial={h} onCancel={() => setEditId(null)} onSave={async (n) => { await updateHabit(h.id, n); setEditId(null); }} />
        )}
      </li>
    );
  }

  return (
    <section>
      <div className="row between">
        <h1>{t("nav.habits")}</h1>
        <button className="btn primary" onClick={() => setAdding(!adding)}>{adding ? t("habits.form.cancel") : <><Icon name="plus" size={18} />{t("habits.new")}</>}</button>
      </div>

      {adding && <HabitForm onCancel={() => setAdding(false)} onSave={async (h) => { await addHabit(h); setAdding(false); }} />}

      <div className="daynav">
        <button className="icon" onClick={() => setDate(addDays(date, -1))} aria-label={t("habits.prevDay")}><Icon name="chevronLeft" size={20} /></button>
        <strong>{dateLabel}</strong>
        <button className="icon" onClick={() => setDate(addDays(date, 1))} disabled={date >= today} aria-label={t("habits.nextDay")}><Icon name="chevronRight" size={20} /></button>
        {date !== today && <button className="chip" onClick={() => setDate(today)}>{t("habits.today")}</button>}
        <span className="muted small">{due.filter((h) => { const l = logsOf(h.id).find((x) => x.date === date); return l?.status === "done"; }).length}/{due.length}</span>
      </div>

      {habits.length === 0 && !adding && <p className="muted">{t("habits.empty")}</p>}
      <ul className="habitlist">{due.map(renderRow)}</ul>
      {other.length > 0 && (
        <>
          <h3 className="muted">{t("habits.notToday")}</h3>
          <ul className="habitlist dim">{other.map(renderRow)}</ul>
        </>
      )}
      {archived.length > 0 && (
        <div className="archived">
          <button className="chip" onClick={() => setShowArchived(!showArchived)}>
            {t("habits.archivedTitle")} ({archived.length})
          </button>
          {showArchived && (
            <ul className="habitlist dim">
              {archived.map((h) => (
                <li key={h.id} className="habit" style={{ ["--hc" as string]: h.color }}>
                  <div className="habit-top">
                    <span className="habit-name"><span className="habit-icon">{h.icon}</span><span className="task-title">{h.name}</span></span>
                    <span className="row">
                      <button className="btn sm" onClick={() => void updateHabit(h.id, { archived: false })}>{t("habits.restore")}</button>
                      <button className="btn sm danger" onClick={() => void confirmDelete(t("habits.confirmDelete"), t("habits.delete"), t("common.cancel"), t("common.areYouSure")).then((ok) => { if (ok) void deleteHabit(h.id); })}>{t("habits.delete")}</button>
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
