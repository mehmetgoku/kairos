import { useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { SOUND_REPEATS, TONE_IDS, type ToneId } from "@focusdeck/core";
import { timer } from "../data";
import { playTone, unlockAudio } from "../lib/sounds";
import { Icon } from "./Icon";

/** Choose the sound that plays when a session ends. Picking a tone, or changing the volume, plays a preview. */
export function SoundSettings() {
  const { t } = useTranslation();
  const { cfg, ready } = useSyncExternalStore(timer.subscribe, timer.getSnapshot);
  if (!ready) return null;

  const change = (patch: Partial<typeof cfg>) => void timer.applyConfig({ ...cfg, ...patch });
  const preview = (id: ToneId, volume = cfg.soundVolume, repeat = 1) => {
    unlockAudio();
    void playTone(id, volume, repeat);
  };
  const pct = Math.round(cfg.soundVolume * 100);

  return (
    <div className="panel">
      <h3>{t("sound.title")}</h3>
      <label className="check">
        <input type="checkbox" checked={cfg.soundEnabled} onChange={(e) => change({ soundEnabled: e.target.checked })} />
        {t("sound.enabled")}
      </label>

      <div className={cfg.soundEnabled ? "sound-body" : "sound-body off"} aria-disabled={!cfg.soundEnabled}>
        <div className="tone-list" role="radiogroup" aria-label={t("sound.tone")}>
          {TONE_IDS.map((id) => (
            <div key={id} className={cfg.sound === id ? "tone on" : "tone"}>
              <button
                type="button"
                role="radio"
                aria-checked={cfg.sound === id}
                className="tone-pick"
                disabled={!cfg.soundEnabled}
                onClick={() => {
                  change({ sound: id });
                  preview(id);
                }}
              >
                <span className="tone-dot">{cfg.sound === id && <Icon name="check" size={14} />}</span>
                <span className="tone-name">{t(`sound.tones.${id}`)}</span>
                <span className="tone-desc muted small">{t(`sound.desc.${id}`)}</span>
              </button>
              <button type="button" className="icon" disabled={!cfg.soundEnabled} aria-label={t("sound.preview", { name: t(`sound.tones.${id}`) })} onClick={() => preview(id)}>
                <Icon name="play" size={18} />
              </button>
            </div>
          ))}
        </div>

        <div className="fld" style={{ marginTop: 16, maxWidth: 420 }}>
          <span className="fld-l">{t("sound.volume")} · {pct}%</span>
          <input
            type="range"
            min={5}
            max={100}
            step={5}
            value={pct}
            disabled={!cfg.soundEnabled}
            style={{ ["--pct" as string]: `${((pct - 5) / 95) * 100}%` }}
            aria-label={t("sound.volume")}
            onChange={(e) => change({ soundVolume: Number(e.target.value) / 100 })}
            onPointerUp={() => preview(cfg.sound)}
            onKeyUp={() => preview(cfg.sound)}
          />
        </div>

        <div className="fld" style={{ marginTop: 16 }}>
          <span className="fld-l">{t("sound.repeat")}</span>
          <div className="seg" role="radiogroup" aria-label={t("sound.repeat")}>
            {SOUND_REPEATS.map((n) => (
              <button key={n} type="button" role="radio" aria-checked={cfg.soundRepeat === n} disabled={!cfg.soundEnabled} className={cfg.soundRepeat === n ? "on" : ""} onClick={() => { change({ soundRepeat: n }); preview(cfg.sound, cfg.soundVolume, n); }}>
                {n}×
              </button>
            ))}
          </div>
        </div>
      </div>
      <p className="muted small" style={{ marginBottom: 0 }}>{t("sound.note")}</p>
    </div>
  );
}
