import { useRef } from "react";
import { useTranslation } from "react-i18next";
import { type DateStr, addDays } from "@focusdeck/core";

/**
 * A due date picker with one-click choices (Today, Tomorrow, Next week, No date) plus a calendar field.
 * The native date field alone was easy to get wrong: a half-typed date looks filled in but has no value,
 * so the task silently ended up without a date. `incomplete` reports that case so the form can say so.
 */
export function DateField({
  value,
  onChange,
  today,
  incomplete,
  onIncomplete,
}: {
  value: DateStr | "";
  onChange: (v: DateStr | "") => void;
  today: DateStr;
  incomplete: boolean;
  onIncomplete: (bad: boolean) => void;
}) {
  const { t } = useTranslation();
  const input = useRef<HTMLInputElement>(null);
  const choices: { label: string; value: DateStr | "" }[] = [
    { label: t("tasks.dueToday"), value: today },
    { label: t("tasks.dueTomorrow"), value: addDays(today, 1) },
    { label: t("tasks.dueNextWeek"), value: addDays(today, 7) },
    { label: t("tasks.dueNone"), value: "" },
  ];
  const pick = (v: DateStr | "") => {
    if (input.current) input.current.value = v; // also clears a half-typed date
    onIncomplete(false);
    onChange(v);
  };
  return (
    <div className="datefield">
      <div className="date-chips" role="radiogroup" aria-label={t("tasks.due")}>
        {choices.map((c) => (
          <button key={c.label} type="button" role="radio" aria-checked={value === c.value && !incomplete} className={value === c.value && !incomplete ? "chip on" : "chip"} onClick={() => pick(c.value)}>
            {c.label}
          </button>
        ))}
      </div>
      <input
        ref={input}
        type="date"
        aria-label={t("tasks.due")}
        className={incomplete ? "invalid" : undefined}
        value={value}
        onChange={(e) => {
          onIncomplete(e.target.validity.badInput);
          onChange(e.target.value);
        }}
        onBlur={(e) => onIncomplete(e.target.validity.badInput)}
      />
      {incomplete && <span className="fld-hint error">{t("tasks.dueIncomplete")}</span>}
    </div>
  );
}
