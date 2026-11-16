import { useEffect, useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import type { PomodoroConfig } from "@focusdeck/core";
import { LANGS, setLang, type Lang } from "../i18n";
import { repo, timer } from "../data";
import { getDayStartHour, setDayStartHour } from "../lib/prefs";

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
  const [dayStart, setDayStart] = useState(getDayStartHour());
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

      <label className="field">
        <span>{t("settings.dayStart")}</span>
        <input type="number" min={0} max={11} value={dayStart} onChange={(e) => { const v = Math.round(Number(e.target.value)); if (v >= 0 && v <= 11) { setDayStart(v); setDayStartHour(v); } }} />
        <span className="muted small">{t("settings.dayStartHelp")}</span>
      </label>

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

      <p className="muted">
        {t("settings.device")}: <code>{device}</code>
      </p>
    </section>
  );
}
