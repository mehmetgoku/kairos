import { Icon } from "./Icon";

/** − 3 + control for small optional counts. `null` means "not set" and shows an em dash. */
export function Stepper({ value, onChange, min = 1, max = 30, label, unit, emptyLabel = "–" }: {
  value: number | null;
  onChange: (v: number | null) => void;
  min?: number;
  max?: number;
  label: string;
  unit?: React.ReactNode;
  emptyLabel?: string;
}) {
  const dec = () => onChange(value == null ? null : value <= min ? null : value - 1);
  const inc = () => onChange(value == null ? min : Math.min(max, value + 1));
  return (
    <div className="stepper" role="group" aria-label={label}>
      <button type="button" className="icon" onClick={dec} disabled={value == null} aria-label={`${label} −`}><Icon name="minus" size={16} /></button>
      <span className="stepper-v" aria-live="polite">{value == null ? <span className="stepper-empty">{emptyLabel}</span> : value}{value != null && unit ? <span className="stepper-u">{unit}</span> : null}</span>
      <button type="button" className="icon" onClick={inc} disabled={value != null && value >= max} aria-label={`${label} +`}><Icon name="plus" size={16} /></button>
    </div>
  );
}
