import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  type DayCell,
  addDays,
  completionRate,
  computeStreaks,
  dayCells,
  excuseBreakdown,
  weekStart,
  weekdayBreakdown,
} from "@focusdeck/core";
import { Icon } from "./Icon";
import { confirmDelete } from "../lib/confirm";
import { type Habit, type LogRow, archiveHabit, deleteHabit, toDef, updateHabit } from "../data/habits";
import { todayStr } from "../data/tasks";
import { freqLabel, weekdayName } from "../lib/freq";

const WEEKS = 20;

export function Heatmap({ habit, logs, weeks = WEEKS }: { habit: Habit; logs: LogRow[]; weeks?: number }) {
  const today = todayStr();
  const from = addDays(weekStart(today), -(weeks - 1) * 7);
  const cells = dayCells(toDef(habit), logs, from, today, today);
  const days: string[] = [];
  for (let i = 0; i < weeks * 7; i++) days.push(addDays(from, i));
  return (
    <div className="heatmap" role="img" aria-label="heatmap">
      {days.map((d) => (
        <span key={d} className={`hm ${(cells[d] ?? "off") as DayCell} ${d > today ? "future" : ""}`} title={`${d} · ${cells[d] ?? ""}`} style={cells[d] === "done" ? { background: habit.color } : undefined} />
      ))}
    </div>
  );
}

const pct = (r: number | null) => (r == null ? "–" : `${Math.round(r * 100)}%`);

export function HabitDetail({ habit, logs, onEdit, onClose }: { habit: Habit; logs: LogRow[]; onEdit: () => void; onClose: () => void }) {
  const { t, i18n } = useTranslation();
  const [pauseTo, setPauseTo] = useState("");
  const today = todayStr();
  const def = toDef(habit);
  const s = computeStreaks(def, logs, today);
  const rate = (days: number | null) => completionRate(def, logs, days ? addDays(today, -(days - 1)) : habit.startDate, today, today);
  const wd = weekdayBreakdown(def, logs, habit.startDate, today, today);
  const wdMax = Math.max(1, ...Object.values(wd).map((x) => x.done + x.missed));
  const excuses = excuseBreakdown(logs);
  const excuseTotal = Object.values(excuses).reduce((a, b) => a + b, 0);
  const unit = t(`habits.unit.${s.unit}`, { count: 2 });
  const pausedNow = habit.pausedRanges.some((r) => today >= r.from && today <= r.to);
  const numeric = habit.target != null;
  const doneLogs = logs.filter((l) => l.status === "done" && (l.value ?? 0) > 0);
  const total = doneLogs.reduce((a, l) => a + (l.value ?? 0), 0);

  return (
    <div className="card detail">
      <div className="row between">
        <h2 className="detail-title">{habit.icon} {habit.name}</h2>
        <button className="icon" onClick={onClose} aria-label={t("habits.close")}><Icon name="x" size={18} /></button>
      </div>
      <p className="muted">{freqLabel(habit.rule, t, i18n.language)}{numeric ? ` · ${habit.target} ${habit.unit}` : ""}</p>

      <div className="stats">
        <div className="stat"><div className="stat-n"><Icon name="flame" size={20} className="flame" />{s.current}</div><div className="muted small">{t("habits.stats.current")} ({unit})</div></div>
        <div className="stat"><div className="stat-n">{s.longest}</div><div className="muted small">{t("habits.stats.longest")}</div></div>
        <div className="stat"><div className="stat-n">{s.strictLongest}</div><div className="muted small">{t("habits.stats.longestStrict")}</div></div>
        <div className="stat"><div className="stat-n">{s.totalDone}</div><div className="muted small">{t("habits.stats.totalDone")}</div></div>
      </div>

      <h3>{t("habits.stats.rate")}</h3>
      <div className="stats">
        {([[7, "7d"], [30, "30d"], [90, "90d"], [null, "all"]] as const).map(([d, k]) => {
          const r = rate(d);
          return (
            <div className="stat" key={k}>
              <div className="stat-n">{pct(r.rate)}</div>
              <div className="muted small">{t(`habits.stats.range.${k}`)} · {r.done}/{r.done + r.missed}</div>
            </div>
          );
        })}
      </div>

      <h3>{t("habits.stats.heatmap")}</h3>
      <Heatmap habit={habit} logs={logs} />
      <div className="legend small muted">
        <span><i className="hm done" style={{ background: habit.color }} /> {t("habits.status.done")}</span>
        <span><i className="hm excused" /> {t("habits.status.excused")}</span>
        <span><i className="hm skipped" /> {t("habits.status.skipped")}</span>
        <span><i className="hm missed" /> {t("habits.status.missed")}</span>
      </div>

      {s.unit === "day" && (
        <>
          <h3>{t("habits.stats.weekday")}</h3>
          <div className="wd">
            {[1, 2, 3, 4, 5, 6, 7].map((d) => {
              const x = wd[d]!;
              const tot = x.done + x.missed;
              return (
                <div className="wd-col" key={d} title={`${x.done}/${tot}`}>
                  <div className="wd-bar"><div className="wd-fill" style={{ height: `${(tot / wdMax) * (x.done / Math.max(1, tot)) * 100}%`, background: habit.color }} /></div>
                  <div className="small muted">{weekdayName(d, i18n.language, "narrow")}</div>
                  <div className="small">{tot ? pct(x.done / tot) : "–"}</div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {numeric && (
        <>
          <h3>{t("habits.stats.numeric")}</h3>
          <p>{t("habits.stats.total")}: <strong>{total} {habit.unit}</strong> · {t("habits.stats.avg")}: <strong>{doneLogs.length ? (total / doneLogs.length).toFixed(1) : "–"} {habit.unit}</strong></p>
        </>
      )}

      {excuseTotal > 0 && (
        <>
          <h3>{t("habits.stats.tolerance")}</h3>
          <p className="muted small">{t("habits.stats.strictNote", { normal: s.longest, strict: s.strictLongest })}</p>
          <ul className="reasons">
            {Object.entries(excuses).sort((a, b) => b[1] - a[1]).map(([tag, n]) => (
              <li key={tag}>{t(`habits.tag.${tag}`, { defaultValue: tag })}: {n} ({Math.round((n / excuseTotal) * 100)}%)</li>
            ))}
          </ul>
          <details>
            <summary>{t("habits.stats.reasons")}</summary>
            <ul className="reasons">
              {logs.filter((l) => l.status === "excused").sort((a, b) => (a.date < b.date ? 1 : -1)).map((l) => (
                <li key={l.id}>{l.date} — {t(`habits.tag.${l.excuseTag ?? "other"}`, { defaultValue: l.excuseTag ?? "" })}{l.excuseReason ? `: ${l.excuseReason}` : ""}</li>
              ))}
            </ul>
          </details>
        </>
      )}

      <div className="row actions">
        <button className="btn" onClick={onEdit}>{t("habits.edit")}</button>
        {pausedNow ? (
          <button className="btn" onClick={() => void updateHabit(habit.id, { pausedRanges: habit.pausedRanges.filter((r) => !(today >= r.from && today <= r.to)) })}>{t("habits.resume")}</button>
        ) : (
          <span className="row">
            <input type="date" value={pauseTo} min={today} onChange={(e) => setPauseTo(e.target.value)} aria-label={t("habits.pauseUntil")} />
            <button className="btn" disabled={!pauseTo} onClick={() => void updateHabit(habit.id, { pausedRanges: [...habit.pausedRanges, { from: today, to: pauseTo }] }).then(() => setPauseTo(""))}>{t("habits.pause")}</button>
          </span>
        )}
        <button className="btn" onClick={() => void archiveHabit(habit.id).then(onClose)}>{t("habits.archive")}</button>
        <button className="btn danger" onClick={() => void confirmDelete(t("habits.confirmDelete"), t("habits.delete"), t("common.cancel"), t("common.areYouSure")).then((ok) => { if (ok) void deleteHabit(habit.id).then(onClose); })}>{t("habits.delete")}</button>
      </div>
    </div>
  );
}
