import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  type Granularity, type MetricResult, type MetricUnit, type RangePreset,
  addDays, autoGranularity, bucketSeries, computeMetrics, correlateFocusHabits, dailyFocus, eachDay, excuseBreakdown,
  focusByHour, focusByProject, goalStats, habitOverview, habitsDaily, presetRange, previousRange, weekStart, weekdayBreakdown, weekdayTotals,
} from "@focusdeck/core";
import { BarChart, CalendarHeat, HBars, LineChart } from "../components/charts";
import { Icon } from "../components/Icon";
import { useAnalyticsData } from "../data/analytics";
import { exportAllJson, exportHabitLogsCsv, exportMetricsCsv, exportSessionsCsv, exportTasksCsv } from "../data/export";
import { weekdayName } from "../lib/freq";

const PRESETS: RangePreset[] = ["today", "week", "month", "30d", "90d", "year"];
const FOCUS_IDS = ["focus.total", "focus.sessions", "focus.avg_session", "focus.completion_rate", "focus.deep_sessions", "focus.active_days", "focus.goal_hit_rate", "focus.goal_streak", "tasks.completed", "tasks.estimate_accuracy"];
const HABIT_IDS = ["habits.completion_rate", "habits.checkins", "habits.missed", "habits.tolerance_used", "habits.best_streak"];
const metricKey = (id: string) => id.replace(/\./g, "_");

/** Locale-aware formatters: "1h 05m" / "1s 05dk", "87%" / "%87". */
const DUR_UNITS: Record<string, { h: string; m: string }> = { tr: { h: "s", m: "dk" } };
function makeFormatters(lang: string) {
  const u = DUR_UNITS[lang.slice(0, 2)] ?? { h: "h", m: "m" };
  const tr = lang.startsWith("tr");
  const fmtDur = (sec: number | null): string => {
    if (sec == null) return "–";
    const m = Math.round(sec / 60);
    if (m < 60) return `${m}${u.m}`;
    return `${Math.floor(m / 60)}${u.h} ${String(m % 60).padStart(2, "0")}${u.m}`;
  };
  const fmtPct = (v: number | null) => (v == null ? "–" : tr ? `%${Math.round(v * 100)}` : `${Math.round(v * 100)}%`);
  const fmtNum = (v: number | null) => (v == null ? "–" : String(Math.round(v * 10) / 10));
  const fmtUnit = (unit: MetricUnit, v: number | null) => (unit === "seconds" ? fmtDur(v) : unit === "ratio" ? fmtPct(v) : fmtNum(v));
  return { fmtDur, fmtPct, fmtNum, fmtUnit };
}

export function Analytics() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const { fmtDur, fmtPct, fmtUnit } = makeFormatters(lang);
  const data = useAnalyticsData();
  const [preset, setPreset] = useState<RangePreset>("30d");
  const [compare, setCompare] = useState(true);
  const [tab, setTab] = useState<"focus" | "habits" | "insights">("focus");
  const [gran, setGran] = useState<Granularity | "auto">("auto");

  const view = useMemo(() => {
    if (!data) return null;
    const { ds } = data;
    const today = ds.opts.today;
    const range = presetRange(preset, today);
    const prev = previousRange(preset, range);
    return { ds, today, range, prev, results: computeMetrics(ds, range, prev) };
  }, [data, preset]);

  if (!data || !view) return null;
  const { ds, today, range, prev, results } = view;
  const dateFmt = new Intl.DateTimeFormat(lang, { day: "numeric", month: "short", timeZone: "UTC" });
  const monthFmt = new Intl.DateTimeFormat(lang, { month: "short", year: "2-digit", timeZone: "UTC" });
  const label = (d: string) => dateFmt.format(new Date(`${d}T12:00:00Z`));
  const rangeLabel = `${range.from}..${range.to}`;
  const byId = Object.fromEntries(results.map((r) => [r.id, r]));

  function Card({ id }: { id: string }) {
    const m = byId[id];
    if (!m) return null;
    const d = m.delta;
    // treat changes that round to 0 as flat, so we never show an up arrow with 0%
    const tiny = d ? (d.pct != null ? Math.round(Math.abs(d.pct) * 100) === 0 : m.unit === "ratio" ? Math.round(Math.abs(d.abs) * 100) === 0 : d.abs === 0) : true;
    const up = d ? d.abs > 0 : false;
    const flat = !d || tiny;
    const good = up === m.higherIsBetter;
    const body = d ? (d.pct != null ? fmtPct(Math.abs(d.pct)) : m.unit === "ratio" ? `${Math.abs(Math.round(d.abs * 100))} pt` : fmtUnit(m.unit, Math.abs(d.abs))) : "";
    return (
      <div className="metric" title={t(`analytics.help.${metricKey(id)}`)}>
        <div className="metric-v">{fmtUnit(m.unit, m.value)}</div>
        <div className="metric-l">{t(`analytics.metrics.${metricKey(id)}`)}</div>
        {compare && (
          <div className={`delta ${flat ? "flat" : good ? "good" : "bad"}`}>
            {d ? (flat ? <Icon name="minus" size={13} /> : <><Icon name={up ? "arrowUp" : "arrowDown"} size={13} />{body}</>) : "–"} <span className="muted small">{t("analytics.vs")} {fmtUnit(m.unit, m.previous)}</span>
          </div>
        )}
      </div>
    );
  }

  // ---------------- focus ----------------
  const daily = dailyFocus(ds.sessions, range, ds.opts);
  const g: Granularity = gran === "auto" ? autoGranularity(range) : gran;
  const buckets = bucketSeries(daily, g);
  const bucketLabel = (s: string) => (g === "month" ? monthFmt.format(new Date(`${s}T12:00:00Z`)) : label(s));
  const sessionsInRange = ds.sessions.filter((s) => {
    const day = new Date(s.startedAt + ds.opts.tzOffsetMin * 60000 - ds.opts.dayStartHour * 3600000).toISOString().slice(0, 10);
    return day >= range.from && day <= range.to;
  });
  const hours = focusByHour(sessionsInRange, ds.opts);
  const wd = weekdayTotals(daily);
  const projects = Object.entries(focusByProject(sessionsInRange)).sort((a, b) => b[1] - a[1]);
  const heatStart = addDays(weekStart(today), -25 * 7);
  const heatDaily = dailyFocus(ds.sessions, { from: heatStart, to: addDays(heatStart, 26 * 7 - 1) }, ds.opts);
  const heatDays = eachDay(heatStart, addDays(heatStart, 26 * 7 - 1)).map((d) => ({ date: d, value: d > today ? 0 : heatDaily[d] ?? 0 }));
  const goal = goalStats(daily, ds.opts.dailyGoalSec, today);

  // ---------------- habits ----------------
  const hDaily = habitsDaily(ds.habits, range, today);
  const hDays = Object.keys(hDaily).sort();
  const rolling = hDays.map((d, i) => {
    let done = 0, due = 0;
    for (let k = Math.max(0, i - 6); k <= i; k++) { done += hDaily[hDays[k]!]!.done; due += hDaily[hDays[k]!]!.due; }
    return { label: label(d), value: due ? done / due : null };
  });
  const overview = habitOverview(ds.habits, range, prev, today);
  const tolerance = ds.habits.reduce<Record<string, number>>((acc, h) => {
    for (const [k, n] of Object.entries(excuseBreakdown(h.logs, range.from, range.to))) acc[k] = (acc[k] ?? 0) + n;
    return acc;
  }, {});
  const habitWeekday = [1, 2, 3, 4, 5, 6, 7].map((d) => {
    let done = 0, missed = 0;
    for (const h of ds.habits) { const b = weekdayBreakdown(h.def, h.logs, range.from, range.to, today)[d]!; done += b.done; missed += b.missed; }
    return { label: weekdayName(d, lang, "short"), value: done + missed ? done / (done + missed) : 0, title: `${weekdayName(d, lang, "long")}: ${done}/${done + missed}` };
  });

  // ---------------- insights ----------------
  const week = presetRange("week", today);
  const weekPrev = previousRange("week", week);
  const weekly = computeMetrics(ds, week, weekPrev, ["focus.total", "focus.sessions", "focus.goal_hit_rate", "tasks.completed", "habits.completion_rate", "habits.checkins"]);
  const ninety = presetRange("90d", today);
  const d90 = dailyFocus(ds.sessions, ninety, ds.opts);
  const hrs90 = focusByHour(ds.sessions.filter((s) => s.startedAt >= Date.parse(`${ninety.from}T00:00:00Z`) - 864e5), ds.opts);
  const topHours = hrs90.map((v, h) => ({ h, v })).filter((x) => x.v > 0).sort((a, b) => b.v - a.v).slice(0, 3);
  const wd90 = weekdayTotals(d90);
  const bestWd = Object.entries(wd90).map(([k, v]) => ({ k: Number(k), avg: v.avg })).sort((a, b) => b.avg - a.avg)[0];
  const insight = correlateFocusHabits(d90, habitsDaily(ds.habits, ninety, today), ds.opts.dailyGoalSec);

  const labelled = (rs: MetricResult[]) => rs.map((m) => ({ ...m, label: t(`analytics.metrics.${metricKey(m.id)}`) }));
  const unitName = (u: "day" | "week" | "month") => t(`habits.unit.${u}_other`);

  return (
    <section>
      <h1>{t("nav.analytics")}</h1>
      <div className="range-bar">
        {PRESETS.map((p) => <button key={p} className={preset === p ? "chip on" : "chip"} onClick={() => setPreset(p)}>{t(`analytics.range.${p}`)}</button>)}
        <label className="check"><input type="checkbox" checked={compare} onChange={(e) => setCompare(e.target.checked)} /> {t("analytics.compare")}</label>
        <span className="muted small">{label(range.from)} – {label(range.to)}{compare ? ` · ${t("analytics.vs")} ${label(prev.from)} – ${label(prev.to)}` : ""}</span>
      </div>

      <div className="tabs" role="tablist">
        {(["focus", "habits", "insights"] as const).map((k) => <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? "tab active" : "tab"} onClick={() => setTab(k)}>{t(`analytics.tab.${k}`)}</button>)}
      </div>

      {tab === "focus" && (
        <>
          <div className="metric-grid">{FOCUS_IDS.map((id) => <Card key={id} id={id} />)}</div>
          <div className="panel">
            <div className="row between">
              <h3>{t("analytics.focusTime")}</h3>
              <select value={gran} onChange={(e) => setGran(e.target.value as Granularity | "auto")} aria-label={t("analytics.granularity")}>
                <option value="auto">{t("analytics.auto")}</option><option value="day">{t("analytics.day")}</option><option value="week">{t("analytics.week")}</option><option value="month">{t("analytics.month")}</option>
              </select>
            </div>
            <BarChart data={buckets.map((b) => ({ label: bucketLabel(b.start), value: b.value / 60, title: `${bucketLabel(b.start)}: ${fmtDur(b.value)}` }))} format={(v) => fmtDur(v * 60)} />
            <p className="muted small">{t("analytics.goalLine", { goal: Math.round(ds.opts.dailyGoalSec / 60), reached: goal.reached, days: goal.days, longest: goal.longest })}</p>
          </div>
          <div className="two">
            <div className="panel">
              <h3>{t("analytics.byHour")}</h3>
              <BarChart data={hours.map((v, h) => ({ label: String(h), value: v / 60, title: `${String(h).padStart(2, "0")}:00 — ${fmtDur(v)}` }))} format={(v) => fmtDur(v * 60)} labelEvery={3} />
            </div>
            <div className="panel">
              <h3>{t("analytics.byWeekday")}</h3>
              <BarChart data={[1, 2, 3, 4, 5, 6, 7].map((d) => ({ label: weekdayName(d, lang, "short"), value: wd[d]!.avg / 60, title: `${weekdayName(d, lang, "long")}: ${fmtDur(wd[d]!.avg)} ${t("analytics.avgPerDay")}` }))} format={(v) => fmtDur(v * 60)} labelEvery={1} />
            </div>
          </div>
          <div className="two">
            <div className="panel">
              <h3>{t("analytics.byProject")}</h3>
              {projects.length === 0 ? <p className="muted">{t("analytics.noData")}</p> : (
                <HBars rows={projects.map(([id, sec]) => ({ label: id === "none" ? t("analytics.noProject") : data.projects[id] ?? "?", value: sec }))} format={fmtDur} />
              )}
            </div>
            <div className="panel">
              <h3>{t("analytics.last26")}</h3>
              <CalendarHeat days={heatDays} format={fmtDur} />
            </div>
          </div>
        </>
      )}

      {tab === "habits" && (
        <>
          {ds.habits.length === 0 ? <p className="muted">{t("analytics.noHabits")}</p> : (
            <>
              <div className="metric-grid">{HABIT_IDS.map((id) => <Card key={id} id={id} />)}</div>
              <div className="panel">
                <h3>{t("analytics.habitTrend")}</h3>
                <LineChart points={rolling} format={fmtPct} fixedMax={1} />
                <p className="muted small">{t("analytics.habitTrendNote")}</p>
              </div>
              <div className="panel">
                <h3>{t("analytics.habitCompare")}</h3>
                <div className="tbl-wrap"><table className="tbl">
                  <thead><tr><th>{t("analytics.habit")}</th><th>{t("analytics.rate")}</th>{compare && <th>{t("analytics.prev")}</th>}<th>{t("analytics.doneMissed")}</th><th>{t("analytics.streak")}</th><th>{t("analytics.longest")}</th><th>{t("habits.stats.tolerance")}</th></tr></thead>
                  <tbody>
                    {overview.map((r) => (
                      <tr key={r.id}>
                        <td>{r.name}</td><td><strong>{fmtPct(r.rate)}</strong></td>{compare && <td className="muted">{fmtPct(r.prevRate)}</td>}
                        <td>{r.done}/{r.done + r.missed} <span className="muted small">{unitName(r.unit)}</span></td><td><span className="streak"><Icon name="flame" size={14} />{r.current}</span></td><td>{r.longest}</td><td>{r.excused}</td>
                      </tr>
                    ))}
                  </tbody>
                </table></div>
              </div>
              <div className="two">
                <div className="panel">
                  <h3>{t("analytics.habitWeekday")}</h3>
                  <BarChart data={habitWeekday} format={fmtPct} labelEvery={1} />
                </div>
                <div className="panel">
                  <h3>{t("analytics.toleranceReasons")}</h3>
                  {Object.keys(tolerance).length === 0 ? <p className="muted">{t("analytics.noTolerance")}</p> : (
                    <HBars rows={Object.entries(tolerance).sort((a, b) => b[1] - a[1]).map(([k, n]) => ({ label: t(`habits.tag.${k}`, { defaultValue: k }), value: n }))} format={(v) => String(v)} color="#38bdf8" />
                  )}
                </div>
              </div>
            </>
          )}
        </>
      )}

      {tab === "insights" && (
        <>
          <div className="panel">
            <h3>{t("analytics.weekly")}</h3>
            <p className="muted small">{label(week.from)} – {label(week.to)} {t("analytics.vs")} {label(weekPrev.from)} – {label(weekPrev.to)}</p>
            <table className="tbl">
              <tbody>
                {weekly.map((m) => (
                  <tr key={m.id}>
                    <td>{t(`analytics.metrics.${metricKey(m.id)}`)}</td><td><strong>{fmtUnit(m.unit, m.value)}</strong></td>
                    <td className="muted">{fmtUnit(m.unit, m.previous)}</td>
                    <td>
                      <span className={m.delta && m.delta.abs !== 0 ? ((m.delta.abs > 0) === m.higherIsBetter ? "delta good" : "delta bad") : "delta flat"}>
                        {m.delta ? (m.delta.abs === 0 ? <Icon name="minus" size={13} /> : <><Icon name={m.delta.abs > 0 ? "arrowUp" : "arrowDown"} size={13} />{m.delta.pct != null ? fmtPct(Math.abs(m.delta.pct)) : fmtUnit(m.unit, Math.abs(m.delta.abs))}</>) : "–"}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="panel">
            <h3>{t("analytics.patterns")}</h3>
            {topHours.length === 0 ? <p className="muted">{t("analytics.noData")}</p> : (
              <>
                <div className="insight">{t("analytics.bestHours", { hours: topHours.map((x) => `${String(x.h).padStart(2, "0")}:00`).join(", ") })}</div>
                {bestWd && bestWd.avg > 0 && <div className="insight">{t("analytics.bestWeekday", { day: weekdayName(bestWd.k, lang, "long"), avg: fmtDur(bestWd.avg) })}</div>}
              </>
            )}
            {insight ? (
              <div className="insight">
                {insight.avgHigh != null && insight.avgLow != null
                  ? t("analytics.corrText", { high: fmtPct(insight.avgHigh), low: fmtPct(insight.avgLow), goal: Math.round(ds.opts.dailyGoalSec / 60), n: insight.n })
                  : t("analytics.corrFew", { n: insight.n })}
                {insight.r != null && <span className="muted small"> · r = {insight.r.toFixed(2)}</span>}
                <div className="muted small">{t("analytics.corrCaveat")}</div>
              </div>
            ) : <p className="muted small">{t("analytics.corrNeed")}</p>}
          </div>

          <div className="panel">
            <h3>{t("analytics.export")}</h3>
            <p className="muted small">{t("analytics.exportHelp")}</p>
            <div className="exports">
              <button className="btn sm" onClick={() => exportMetricsCsv(rangeLabel, labelled(results))}>{t("analytics.exp.metrics")}</button>
              <button className="btn sm" onClick={() => void exportSessionsCsv()}>{t("analytics.exp.sessions")}</button>
              <button className="btn sm" onClick={() => void exportHabitLogsCsv()}>{t("analytics.exp.habitLogs")}</button>
              <button className="btn sm" onClick={() => void exportTasksCsv()}>{t("analytics.exp.tasks")}</button>
              <button className="btn sm" onClick={() => void exportAllJson()}>{t("analytics.exp.all")}</button>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
