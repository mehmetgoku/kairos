import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Icon } from "./Icon";
import { parseMinutes } from "../lib/durations";

/**
 * The big countdown. While the timer is idle, clicking it turns it into a minutes field so the length
 * of the current phase can be changed on the spot. Enter or leaving the field saves, Escape cancels.
 */
export function ClockEditor({ clock, minutes, min, max, editable, onCommit }: {
  clock: string;
  minutes: number;
  min: number;
  max: number;
  editable: boolean;
  onCommit: (minutes: number) => void;
}) {
  const { t } = useTranslation();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const done = useRef(true); // true while not editing; guards against saving twice (Enter, then blur)

  useEffect(() => {
    if (!editable) setEditing(false); // the timer started: leave edit mode
  }, [editable]);
  useEffect(() => {
    if (editing) {
      input.current?.focus();
      input.current?.select();
    }
  }, [editing]);

  const start = () => {
    if (!editable) return;
    done.current = false;
    setDraft(String(minutes));
    setEditing(true);
  };
  const finish = (save: boolean) => {
    if (done.current) return;
    done.current = true;
    setEditing(false);
    if (!save) return;
    const v = parseMinutes(draft);
    if (v == null) return; // not a number: keep the old length
    const next = Math.min(max, Math.max(min, v));
    if (next !== minutes) onCommit(next);
  };

  if (editing) {
    return (
      <div className="clock-edit">
        <input
          ref={input}
          inputMode="numeric"
          aria-label={t("timer.editDuration")}
          value={draft}
          maxLength={7}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => finish(true)}
          onKeyDown={(e) => {
            if (e.key === "Enter") finish(true);
            if (e.key === "Escape") finish(false);
          }}
        />
        <span className="clock-unit">{t("timer.min")}</span>
        <span className="clock-hint">{t("timer.editRange", { min, max })}</span>
      </div>
    );
  }

  return (
    <button
      type="button"
      className={editable ? "clock clock-btn" : "clock clock-btn locked"}
      onClick={start}
      disabled={!editable}
      title={editable ? t("timer.editDuration") : t("timer.editLocked")}
      aria-label={editable ? `${clock}. ${t("timer.editDuration")}` : clock}
    >
      {clock}
      {editable && <Icon name="edit" size={16} className="clock-pen" />}
    </button>
  );
}
