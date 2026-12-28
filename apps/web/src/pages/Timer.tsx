import { useEffect, useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { useLiveQuery } from "dexie-react-hooks";
import { type Phase, TIMER_MODES, cycleProgress, dayOf, elapsedSec, focusByDay, formatClock, formatElapsed, remainingSec } from "@focusdeck/core";
import { db, timer } from "../data";
import { useTasks } from "../data/tasks";
import { dayStartFromRow } from "../lib/prefs";
import { addNote } from "../data/notes";
import { ClockEditor } from "../components/ClockEditor";
import { Icon } from "../components/Icon";
import { APP_NAME } from "../lib/brand";
import { confirmAction } from "../lib/confirm";
import { DURATION_LIMITS, PHASE_DURATION_KEY, phaseMinutes } from "../lib/durations";

const PHASES: Phase[] = ["focus", "short", "long"];
const tzOffsetMin = () => -new Date().getTimezoneOffset();
const RING_R = 154;
const RING_C = 2 * Math.PI * RING_R;

export function Timer() {
  const { t, i18n } = useTranslation();
  const snap = useSyncExternalStore(timer.subscribe, timer.getSnapshot);
  const { state, cfg, ready, lastSession } = snap;
  const [sessionNote, setSessionNote] = useState("");
  const sw = !!state.stopwatch;
  const left = remainingSec(state, snap.now);
  const counted = elapsedSec(state, snap.now);
  const clock = sw ? formatElapsed(counted) : formatClock(left);
  const running = state.status === "running";
  const idle = state.status === "idle";

  const tasks = useTasks()?.filter((x) => x.status === "todo") ?? [];
  const [label, setLabel] = useState("");
  useEffect(() => setLabel(state.label ?? ""), [state.label]);

  useEffect(() => {
    document.title = idle ? APP_NAME : `${clock} · ${t(sw ? "timer.mode.stopwatch" : `timer.phase.${state.phase}`)}`;
    return () => {
      document.title = APP_NAME;
    };
  }, [clock, idle, state.phase, sw, t]);

  const today = useLiveQuery(async () => {
    const dayStartHour = dayStartFromRow(await db.settings.get("prefs")); // re-runs when the boundary changes
    const rows = await db.sessions.filter((r) => r.deletedAt == null).toArray();
    const sessions = rows.map((r) => ({
      startedAt: r.startedAt as number,
      plannedSec: r.plannedSec as number,
      actualSec: r.actualSec as number,
      type: r.type as Phase,
      status: r.status as "completed" | "cancelled",
    }));
    const key = dayOf(Date.now(), tzOffsetMin(), dayStartHour);
    const sec = focusByDay(sessions, { tzOffsetMin: tzOffsetMin(), dayStartHour })[key] ?? 0;
    const count = sessions.filter(
      (s) => s.type === "focus" && s.status === "completed" && dayOf(s.startedAt, tzOffsetMin(), dayStartHour) === key,
    ).length;
    return { sec, count };
  }, [], { sec: 0, count: 0 });

  const progress = cycleProgress(state, cfg);
  const goalSec = cfg.dailyGoalMin * 60;
  const pct = Math.min(100, Math.round(((today?.sec ?? 0) / goalSec) * 100));
  // the arc shows the time that is LEFT and shrinks as it runs (like the iPhone timer)
  // a stopwatch's arc fills once an hour, like a clock's minute hand
  const remaining = sw ? (idle ? 0 : (counted % 3600) / 3600 || (counted ? 1 : 0)) : idle ? 1 : Math.max(0, Math.min(1, left / state.plannedSec));
  const timeFmt = new Intl.DateTimeFormat(i18n.language, { timeStyle: "short" });
  const endsAt = timeFmt.format(new Date(snap.now + left * 1000));
  const startedAt = state.startedAt != null ? timeFmt.format(new Date(state.startedAt)) : "";

  if (!ready) return null;

  return (
    <section className={`timer ios phase-${state.phase}${sw ? " stopwatch" : ""}`}>
      <div className="seg timer-mode" role="radiogroup" aria-label={t("timer.modeLabel")}>
        {TIMER_MODES.map((m) => (
          <button
            key={m}
            role="radio"
            aria-checked={(m === "stopwatch") === sw}
            className={(m === "stopwatch") === sw ? "on" : ""}
            disabled={!idle}
            title={idle ? undefined : t("timer.modeLocked")}
            onClick={() => void timer.setMode(m)}
          >
            <Icon name={m === "stopwatch" ? "stopwatch" : "timer"} size={15} />
            {t(`timer.mode.${m}`)}
          </button>
        ))}
      </div>

      {!sw && <div className="tabs" role="tablist">
        {PHASES.map((p) => (
          <button
            key={p}
            role="tab"
            aria-selected={state.phase === p}
            className={state.phase === p ? "tab active" : "tab"}
            disabled={!idle}
            onClick={() => void timer.setPhase(p)}
          >
            {t(`timer.phase.${p}`)}
          </button>
        ))}
      </div>}

      <div className={clock.length > 5 ? "dial wide" : "dial"}>
        <svg className="ring" viewBox="0 0 320 320" aria-hidden="true">
          <circle className="ring-track" cx="160" cy="160" r={RING_R} />
          <circle className="ring-arc" cx="160" cy="160" r={RING_R} strokeDasharray={`${remaining * RING_C} ${RING_C}`} />
        </svg>
        <div className="dial-inner">
          {sw ? <div className="clock" aria-live="off">{clock}</div> : <ClockEditor
            clock={clock}
            minutes={phaseMinutes(cfg, state.phase)}
            min={DURATION_LIMITS[PHASE_DURATION_KEY[state.phase]][0]}
            max={DURATION_LIMITS[PHASE_DURATION_KEY[state.phase]][1]}
            editable={idle}
            onCommit={(m) => void timer.applyConfig({ ...cfg, [PHASE_DURATION_KEY[state.phase]]: m })}
          />}
          <div className="dial-sub">
            {sw ? (
              state.status === "paused" ? t("timer.swStopped") : running ? t("timer.startedAt", { time: startedAt }) : t("timer.mode.stopwatch")
            ) : running ? (
              <><Icon name="bell" size={16} />{endsAt}</>
            ) : state.status === "paused" ? (
              t("timer.status.paused")
            ) : (
              t(`timer.phase.${state.phase}`)
            )}
          </div>
        </div>
      </div>

      {sw ? (
        // stopwatch: Start / Stop as often as you like (the time stays), Save when you choose
        <div className="ios-buttons">
          <button
            className="round"
            disabled={idle || counted < cfg.minRecordSec}
            title={!idle && counted < cfg.minRecordSec ? t("timer.swTooShort", { min: Math.round(cfg.minRecordSec / 60) }) : undefined}
            onClick={() => void timer.end()}
          >
            {t("timer.save")}
          </button>
          {running
            ? <button className="round tint stop" onClick={() => void timer.pause()}>{t("timer.stop")}</button>
            : <button className="round tint" onClick={() => void (idle ? timer.start(label.trim() || null) : timer.resume())}>{t("timer.start")}</button>}
        </div>
      ) : (
        <div className="ios-buttons">
          <button className="round" disabled={idle} onClick={() => void timer.end()}>
            {state.phase === "focus" ? t("timer.stop") : t("timer.skip")}
          </button>
          {idle && <button className="round tint" onClick={() => void timer.start(label.trim() || null)}>{t("timer.start")}</button>}
          {running && <button className="round tint" onClick={() => void timer.pause()}>{t("timer.pause")}</button>}
          {state.status === "paused" && <button className="round tint" onClick={() => void timer.resume()}>{t("timer.resume")}</button>}
        </div>
      )}
      {sw && state.status === "paused" && (
        <button
          className="btn sm sw-reset"
          onClick={() =>
            void confirmAction({ message: t("timer.swResetAsk", { time: clock }), confirmLabel: t("timer.swReset"), cancelLabel: t("common.cancel"), danger: true })
              .then((ok) => { if (ok) void timer.resetStopwatch(); })
          }
        >
          {t("timer.swReset")}
        </button>
      )}

      <div className="group">
        <label className="g-row">
          <span className="g-l">{t("timer.task")}</span>
          <span className="g-v">
            <select
              className="g-select"
              aria-label={t("timer.task")}
              value={state.taskId ?? ""}
              disabled={state.phase !== "focus" || !idle}
              onChange={(e) => {
                const task = tasks.find((x) => x.id === e.target.value);
                void timer.setTask(task?.id ?? null, task?.title ?? null);
              }}
            >
              <option value="">{t("timer.freeLabel")}</option>
              {state.taskId && !tasks.some((x) => x.id === state.taskId) && <option value={state.taskId}>{state.label}</option>}
              {tasks.map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}
            </select>
            <Icon name="chevronRight" size={16} />
          </span>
        </label>
        {!state.taskId && (
          <label className="g-row">
            <span className="g-l">{t("timer.labelRow")}</span>
            <input
              className="g-input"
              placeholder={t("timer.labelPlaceholder")}
              value={label}
              maxLength={120}
              onChange={(e) => setLabel(e.target.value)}
              onBlur={() => void timer.setLabel(label.trim() || null)}
              disabled={state.phase !== "focus"}
            />
          </label>
        )}
      </div>

      {sw ? (
        <p className="muted timer-note">{t("timer.stopwatchHint", { min: Math.round(cfg.minRecordSec / 60) })}</p>
      ) : (
        <div className="dots" aria-label={t("timer.cycle")}>
          {Array.from({ length: progress.total }, (_, i) => (
            <span key={i} className={i < progress.done ? "dot on" : "dot"} />
          ))}
        </div>
      )}

      {lastSession && (
        <div className="card session-note">
          <div className="muted">{t("timer.sessionNoteTitle")}{lastSession.label ? ` — ${lastSession.label}` : ""}</div>
          <textarea value={sessionNote} onChange={(e) => setSessionNote(e.target.value)} placeholder={t("timer.sessionNotePlaceholder")} rows={3} />
          <div className="row">
            <button
              className="btn sm primary"
              disabled={!sessionNote.trim()}
              onClick={() =>
                void addNote({ title: lastSession.label ?? "", body: sessionNote.trim(), folder: "Sessions", taskId: lastSession.taskId, sessionId: lastSession.id }).then(() => {
                  setSessionNote("");
                  timer.dismissLastSession();
                })
              }
            >
              {t("timer.sessionNoteSave")}
            </button>
            <button className="btn sm" onClick={() => { setSessionNote(""); timer.dismissLastSession(); }}>{t("timer.sessionNoteSkip")}</button>
          </div>
        </div>
      )}

      <div className="today card">
        <div className="muted">{t("timer.today")}</div>
        <div className="today-row">
          <strong>{Math.floor((today?.sec ?? 0) / 60)} {t("timer.min")}</strong>
          <span className="muted">
            {today?.count ?? 0} {t("timer.sessions")} · {t("timer.goal")} {cfg.dailyGoalMin} {t("timer.min")}
          </span>
        </div>
        <div className="bar"><div className="bar-fill" style={{ width: `${pct}%` }} /></div>
      </div>
    </section>
  );
}
