import { useEffect, useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import type { PomodoroConfig } from "@focusdeck/core";
import { LANGS, setLang, type Lang } from "../i18n";
import { SyncSettings } from "../components/SyncSettings";
import { repo, timer } from "../data";
import { MAX_DAY_END_MIN, formatHm, getDayEndMinutes, parseHm, setDayEndMinutes } from "../lib/prefs";

type NumKey = "focusMin" | "shortMin" | "longMin" | "longEvery" | "dailyGoalMin";
const NUMS: { key: NumKey; label: string; min: number; max: number }[] = [
  { key: "focusMin", label: "settings.focusMin", min: 1, max: 180 },
  { key: "shortMin", label: "settings.shortMin", min: 1, max: 60 },
  { key: "longMin", label: "settings.longMin", min: 1, max: 120 },
  { key: "longEvery", label: "settings.longEvery", min: 2, max: 12 },
  { key: "dailyGoalMin", label: "settings.dailyGoal", min: 10, max: 960 },
];

export function Settings() {
  const { t, i18n } = useTranslation();
  const [device, setDevice] = useState("");
  const [dayEnd, setDayEnd] = useState(formatHm(getDayEndMinutes()));
  const dayEndMin = parseHm(dayEnd);
  const { cfg, ready } = useSyncExternalStore(timer.subscribe, timer.getSnapshot);
  useEffect(() => {
    void repo.deviceId().then(setDevice);
  }, []);

  const change = (patch: Partial<PomodoroConfig>) => void timer.applyConfig({ ...cfg, ...patch });

  return (
    <section>
      <h1>{t("nav.settings")}</h1>
      <label className="field">
        <span>{t("settings.language")}</span>
        <select value={i18n.language} onChange={(e) => setLang(e.target.value as Lang)}>
          {LANGS.map((l) => (
            <option key={l} value={l}>
              {l === "en" ? t("settings.english") : t("settings.turkish")}
            </option>
          ))}
        </select>
      </label>

      <div className="field">
        <label htmlFor="day-end">{t("settings.dayEnd")}</label>
        <div className="row">
          <input
            id="day-end"
            type="time"
            value={dayEnd}
            max={formatHm(MAX_DAY_END_MIN)}
            onChange={(e) => {
              setDayEnd(e.target.value);
              const m = parseHm(e.target.value);
              if (m != null) void setDayEndMinutes(m);
            }}
          />
          {["00:00", "02:00", "03:00", "04:00", "05:00"].map((p) => (
            <button key={p} type="button" className={dayEnd === p ? "chip on" : "chip"} onClick={() => { setDayEnd(p); void setDayEndMinutes(parseHm(p)!); }}>{p}</button>
          ))}
        </div>
        {dayEndMin == null ? (
          <span className="error small">{t("settings.dayEndInvalid", { max: formatHm(MAX_DAY_END_MIN) })}</span>
        ) : (
          <span className="muted small">
            {dayEndMin === 0 ? t("settings.dayEndMidnight") : t("settings.dayEndExample", { time: formatHm(dayEndMin), early: formatHm(Math.max(0, dayEndMin - 90)) })}
          </span>
        )}
      </div>

      {ready && (
        <>
          <h2>{t("settings.pomodoro")}</h2>
          {NUMS.map((n) => (
            <label className="field" key={n.key}>
              <span>{t(n.label)}</span>
              <input
                type="number"
                min={n.min}
                max={n.max}
                value={cfg[n.key]}
                onChange={(e) => {
                  const v = Math.round(Number(e.target.value));
                  if (Number.isFinite(v) && v >= n.min && v <= n.max) change({ [n.key]: v });
                }}
              />
            </label>
          ))}
          <label className="check">
            <input type="checkbox" checked={cfg.autoStartBreaks} onChange={(e) => change({ autoStartBreaks: e.target.checked })} />
            {t("settings.autoBreaks")}
          </label>
          <label className="check">
            <input type="checkbox" checked={cfg.autoStartFocus} onChange={(e) => change({ autoStartFocus: e.target.checked })} />
            {t("settings.autoFocus")}
          </label>
        </>
      )}

      <SyncSettings />

      <p className="muted">
        {t("settings.device")}: <code>{device}</code>
      </p>
    </section>
  );
}
