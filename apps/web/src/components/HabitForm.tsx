import { useState } from "react";
import { useTranslation } from "react-i18next";
import { type FrequencyRule, validateRule } from "@focusdeck/core";
import { type Habit, type NewHabit } from "../data/habits";
import { NumberInput } from "./NumberInput";
import { todayStr } from "../data/tasks";
import { weekdayName, monthName } from "../lib/freq";

type Kind = FrequencyRule["type"];
const KINDS: Kind[] = ["daily", "weekdays", "every_n_days", "x_per_week", "x_per_month", "monthly_day", "monthly_nth_weekday", "yearly"];
const ICONS = ["✅", "💧", "📖", "🏃", "🧘", "💪", "🥗", "😴", "✍️", "🎸", "🧹", "💊"];
const COLORS = ["#f97316", "#22c55e", "#38bdf8", "#a78bfa", "#f43f5e", "#eab308"];

export function HabitForm({ initial, onSave, onCancel }: { initial?: Habit; onSave: (h: NewHabit) => void | Promise<void>; onCancel: () => void }) {
  const { t, i18n } = useTranslation();
  const r = initial?.rule;
  const [name, setName] = useState(initial?.name ?? "");
  const [icon, setIcon] = useState(initial?.icon ?? ICONS[0]!);
  const [color, setColor] = useState(initial?.color ?? COLORS[0]!);
  const [kind, setKind] = useState<Kind>(r?.type ?? "daily");
  const [days, setDays] = useState<number[]>(r?.type === "weekdays" ? [...r.days] : [1, 2, 3, 4, 5]);
  const [n, setN] = useState(r?.type === "every_n_days" ? r.n : 2);
  const [count, setCount] = useState(r?.type === "x_per_week" || r?.type === "x_per_month" ? r.count : 3);
  const [day, setDay] = useState(r?.type === "monthly_day" ? r.day : 1);
  const [nth, setNth] = useState<1 | 2 | 3 | 4 | -1>(r?.type === "monthly_nth_weekday" ? r.nth : 1);
  const [wd, setWd] = useState(r?.type === "monthly_nth_weekday" ? r.weekday : 1);
  const [month, setMonth] = useState(r?.type === "yearly" ? r.month : 1);
  const [yday, setYday] = useState(r?.type === "yearly" ? r.day : 1);
  const [numeric, setNumeric] = useState(initial?.target != null);
  const [target, setTarget] = useState(initial?.target ?? 8);
  const [unit, setUnit] = useState(initial?.unit ?? "");
  const [quota, setQuota] = useState(initial?.toleranceQuota ?? 0);
  const [period, setPeriod] = useState<"week" | "month">(initial?.tolerancePeriod ?? "month");
  const [start, setStart] = useState(initial?.startDate ?? todayStr());
  const [error, setError] = useState<string | null>(null);

  function buildRule(): FrequencyRule {
    switch (kind) {
      case "daily": return { type: "daily" };
      case "weekdays": return { type: "weekdays", days: [...days].sort() };
      case "every_n_days": return { type: "every_n_days", n };
      case "x_per_week": return { type: "x_per_week", count };
      case "x_per_month": return { type: "x_per_month", count };
      case "monthly_day": return { type: "monthly_day", day };
      case "monthly_nth_weekday": return { type: "monthly_nth_weekday", nth, weekday: wd };
      case "yearly": return { type: "yearly", month, day: yday };
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const rule = buildRule();
    const bad = validateRule(rule);
    if (!name.trim()) return setError(t("habits.form.errName"));
    if (bad) return setError(t("habits.form.errRule"));
    if (numeric && !(target > 0)) return setError(t("habits.form.errTarget"));
    setError(null);
    await onSave({
      name: name.trim(), icon, color, rule, startDate: start, endDate: initial?.endDate ?? null,
      target: numeric ? target : null, unit: numeric ? unit.trim() : "",
      toleranceQuota: quota, tolerancePeriod: period, pausedRanges: initial?.pausedRanges ?? [],
    });
  }

  const toggleDay = (d: number) => setDays((cur) => (cur.includes(d) ? cur.filter((x) => x !== d) : [...cur, d]));

  return (
    <form className="card habit-form" onSubmit={(e) => void submit(e)}>
      <div className="row">
        <input className="grow" value={name} onChange={(e) => setName(e.target.value)} placeholder={t("habits.form.name")} maxLength={80} autoFocus />
        <div className="swatches">
          {COLORS.map((c) => (
            <button type="button" key={c} className={c === color ? "swatch on" : "swatch"} style={{ background: c }} onClick={() => setColor(c)} aria-label={c} />
          ))}
        </div>
      </div>

      <div className="fld">
        <span className="fld-l">{t("habits.form.icon")}</span>
        <div className="emoji-grid" role="radiogroup" aria-label={t("habits.form.icon")}>
          {ICONS.map((i) => <button key={i} type="button" role="radio" aria-checked={icon === i} className={icon === i ? "emoji on" : "emoji"} onClick={() => setIcon(i)}>{i}</button>)}
        </div>
      </div>

      <label className="field wide">
        <span>{t("habits.form.frequency")}</span>
        <select value={kind} onChange={(e) => setKind(e.target.value as Kind)}>
          {KINDS.map((k) => <option key={k} value={k}>{t(`habits.kind.${k}`)}</option>)}
        </select>
      </label>

      {kind === "weekdays" && (
        <div className="row">
          {[1, 2, 3, 4, 5, 6, 7].map((d) => (
            <button type="button" key={d} className={days.includes(d) ? "chip on" : "chip"} onClick={() => toggleDay(d)}>{weekdayName(d, i18n.language)}</button>
          ))}
        </div>
      )}
      {kind === "every_n_days" && (
        <label className="row">{t("habits.form.every")} <NumberInput value={n} onChange={setN} min={1} max={365} className="narrow" /> {t("habits.form.days")}</label>
      )}
      {(kind === "x_per_week" || kind === "x_per_month") && (
        <label className="row"><NumberInput value={count} onChange={setCount} min={1} max={kind === "x_per_week" ? 7 : 31} className="narrow" /> {kind === "x_per_week" ? t("habits.form.timesWeek") : t("habits.form.timesMonth")}</label>
      )}
      {kind === "monthly_day" && (
        <label className="row">{t("habits.form.dayOfMonth")} <NumberInput value={day} onChange={setDay} min={1} max={31} className="narrow" /></label>
      )}
      {kind === "monthly_nth_weekday" && (
        <div className="row">
          <select value={nth} onChange={(e) => setNth(Number(e.target.value) as 1 | 2 | 3 | 4 | -1)}>
            {([1, 2, 3, 4, -1] as const).map((v) => <option key={v} value={v}>{t(`habits.nth.${v}`)}</option>)}
          </select>
          <select value={wd} onChange={(e) => setWd(Number(e.target.value))}>
            {[1, 2, 3, 4, 5, 6, 7].map((d) => <option key={d} value={d}>{weekdayName(d, i18n.language, "long")}</option>)}
          </select>
          <span className="muted">{t("habits.form.ofMonth")}</span>
        </div>
      )}
      {kind === "yearly" && (
        <div className="row">
          <select value={month} onChange={(e) => setMonth(Number(e.target.value))}>
            {Array.from({ length: 12 }, (_, i) => <option key={i} value={i + 1}>{monthName(i + 1, i18n.language)}</option>)}
          </select>
          <NumberInput value={yday} onChange={setYday} min={1} max={31} className="narrow" />
        </div>
      )}

      <div className="row">
        <label className="check"><input type="checkbox" checked={numeric} onChange={(e) => setNumeric(e.target.checked)} /> {t("habits.form.numeric")}</label>
        {numeric && (
          <>
            <NumberInput value={target} onChange={setTarget} min={0.01} max={1000000} integer={false} className="narrow" ariaLabel={t("habits.form.target")} />
            <input value={unit} onChange={(e) => setUnit(e.target.value)} placeholder={t("habits.form.unit")} className="narrow2" maxLength={16} />
          </>
        )}
      </div>

      <div className="row">
        <span>{t("habits.form.tolerance")}</span>
        <NumberInput value={quota} onChange={setQuota} min={0} max={31} className="narrow" ariaLabel={t("habits.form.tolerance")} />
        <select value={period} onChange={(e) => setPeriod(e.target.value as "week" | "month")}>
          <option value="week">{t("habits.form.perWeek")}</option>
          <option value="month">{t("habits.form.perMonth")}</option>
        </select>
      </div>
      <p className="muted small">{t("habits.form.toleranceHelp")}</p>

      <label className="row">{t("habits.form.start")} <input type="date" value={start} onChange={(e) => setStart(e.target.value)} /></label>

      {error && <p className="error">{error}</p>}
      <div className="row">
        <button className="btn primary" type="submit">{t("habits.form.save")}</button>
        <button className="btn" type="button" onClick={onCancel}>{t("habits.form.cancel")}</button>
      </div>
    </form>
  );
}
