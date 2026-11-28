import { useEffect, useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import type { PomodoroConfig } from "@focusdeck/core";
import { LANGS, setLang, type Lang } from "../i18n";
import { NumberInput } from "../components/NumberInput";
import { SoundSettings } from "../components/SoundSettings";
import { SyncSettings } from "../components/SyncSettings";
import { TimeField } from "../components/TimeField";
import { UpdateSettings } from "../components/UpdateSettings";
import { repo, timer } from "../data";
import { DURATION_LIMITS } from "../lib/durations";
import { MAX_DAY_END_MIN, formatHm, getDayEndMinutes, setDayEndMinutes } from "../lib/prefs";

type NumKey = "focusMin" | "shortMin" | "longMin" | "longEvery" | "dailyGoalMin";
const NUMS: { key: NumKey; label: string; min: number; max: number }[] = [
  { key: "focusMin", label: "settings.focusMin", min: DURATION_LIMITS.focusMin[0], max: DURATION_LIMITS.focusMin[1] },
  { key: "shortMin", label: "settings.shortMin", min: DURATION_LIMITS.shortMin[0], max: DURATION_LIMITS.shortMin[1] },
  { key: "longMin", label: "settings.longMin", min: DURATION_LIMITS.longMin[0], max: DURATION_LIMITS.longMin[1] },
  { key: "longEvery", label: "settings.longEvery", min: 2, max: 12 },
  { key: "dailyGoalMin", label: "settings.dailyGoal", min: 10, max: 960 },
];
const DAY_END_PRESETS = [0, 120, 180, 240, 300];

export function Settings() {
  const { t, i18n } = useTranslation();
  const [device, setDevice] = useState("");
  const [dayEnd, setDayEnd] = useState(getDayEndMinutes());
  const { cfg, ready } = useSyncExternalStore(timer.subscribe, timer.getSnapshot);
  useEffect(() => {
    void repo.deviceId().then(setDevice);
  }, []);

  const change = (patch: Partial<PomodoroConfig>) => void timer.applyConfig({ ...cfg, ...patch });
  const pickDayEnd = (m: number) => {
    setDayEnd(m);
    void setDayEndMinutes(m);
  };

  return (
    <section>
      <h1>{t("nav.settings")}</h1>

      <div className="panel">
        <h3>{t("settings.general")}</h3>
        <label className="field">
          <span>{t("settings.language")}</span>
          <select value={i18n.language} onChange={(e) => setLang(e.target.value as Lang)}>
            {LANGS.map((l) => (
              <option key={l} value={l}>{l === "en" ? t("settings.english") : t("settings.turkish")}</option>
            ))}
          </select>
        </label>
      </div>

      <div className="panel">
        <h3>{t("settings.dayEnd")}</h3>
        <TimeField id="day-end" label={t("settings.dayEnd")} value={dayEnd} onChange={pickDayEnd} max={MAX_DAY_END_MIN} step={5} presets={DAY_END_PRESETS} />
        <p className="muted small" style={{ maxWidth: 520 }}>
          {dayEnd === 0
            ? t("settings.dayEndMidnight")
            : t("settings.dayEndExample", { time: formatHm(dayEnd), early: formatHm(Math.max(0, dayEnd - 90)) })}
        </p>
      </div>

      {ready && (
        <div className="panel">
          <h3>{t("settings.pomodoro")}</h3>
          <div className="settings-grid">
            {NUMS.map((n) => (
              <label className="field" key={n.key}>
                <span>{t(n.label)}</span>
                <NumberInput value={cfg[n.key]} min={n.min} max={n.max} onChange={(v) => change({ [n.key]: v })} />
              </label>
            ))}
          </div>
          <label className="check">
            <input type="checkbox" checked={cfg.autoStartBreaks} onChange={(e) => change({ autoStartBreaks: e.target.checked })} />
            {t("settings.autoBreaks")}
          </label>
          <label className="check">
            <input type="checkbox" checked={cfg.autoStartFocus} onChange={(e) => change({ autoStartFocus: e.target.checked })} />
            {t("settings.autoFocus")}
          </label>
        </div>
      )}

      <SoundSettings />

      <SyncSettings />
      <UpdateSettings />

      <p className="muted small">
        {t("settings.device")}: <code>{device}</code>
      </p>
    </section>
  );
}
