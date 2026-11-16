import { Icon } from "./Icon";

const two = (n: number) => String(n).padStart(2, "0");

/**
 * Time-of-day picker built for quick, forgiving input: a large readout with − / + buttons,
 * a slider, and one-tap presets. Values are minutes after midnight.
 */
export function TimeField({ value, onChange, max = 720, step = 5, presets, id, label }: {
  value: number;
  onChange: (min: number) => void;
  max?: number;
  step?: number;
  presets: number[];
  id: string;
  label: string;
}) {
  const clamp = (v: number) => Math.min(max, Math.max(0, v));
  const pct = (value / max) * 100;
  return (
    <div className="timefield">
      <div className="tf-display">
        <button type="button" className="icon" onClick={() => onChange(clamp(value - step))} disabled={value <= 0} aria-label={`${label} −${step} min`}><Icon name="minus" size={18} /></button>
        <output className="tf-time" htmlFor={id} aria-live="polite">
          <span>{two(Math.floor(value / 60))}</span><i>:</i><span>{two(value % 60)}</span>
        </output>
        <button type="button" className="icon" onClick={() => onChange(clamp(value + step))} disabled={value >= max} aria-label={`${label} +${step} min`}><Icon name="plus" size={18} /></button>
      </div>
      <input id={id} className="tf-range" type="range" min={0} max={max} step={step} value={value} style={{ ["--pct" as string]: `${pct}%` }} onChange={(e) => onChange(clamp(Number(e.target.value)))} aria-label={label} />
      <div className="tf-scale" aria-hidden="true"><span>00:00</span><span>06:00</span><span>{two(Math.floor(max / 60))}:00</span></div>
      <div className="tf-presets">
        {presets.map((p) => (
          <button key={p} type="button" className={value === p ? "chip on" : "chip"} onClick={() => onChange(p)}>{two(Math.floor(p / 60))}:{two(p % 60)}</button>
        ))}
      </div>
    </div>
  );
}
