import { useEffect, useState } from "react";

/**
 * Number field that lets people edit freely: it keeps what you type as text, applies every valid value
 * immediately, and only snaps back (or clamps) when you leave the field. Clearing the box to type a
 * new number works.
 */
export function NumberInput({ value, onChange, min, max, integer = true, className, id, ariaLabel }: {
  value: number;
  onChange: (v: number) => void;
  min: number;
  max: number;
  integer?: boolean;
  className?: string;
  id?: string;
  ariaLabel?: string;
}) {
  const [draft, setDraft] = useState(String(value));
  const [focused, setFocused] = useState(false);

  // follow outside changes (sync, reset) unless the person is typing
  useEffect(() => {
    if (!focused) setDraft(String(value));
  }, [value, focused]);

  const parse = (s: string): number | null => {
    if (s.trim() === "") return null;
    const n = Number(s);
    if (!Number.isFinite(n) || (integer && !Number.isInteger(n))) return null;
    return n;
  };

  return (
    <input
      id={id}
      aria-label={ariaLabel}
      className={className}
      type="number"
      inputMode={integer ? "numeric" : "decimal"}
      step={integer ? 1 : "any"}
      min={min}
      max={max}
      value={draft}
      onFocus={() => setFocused(true)}
      onChange={(e) => {
        setDraft(e.target.value);
        const n = parse(e.target.value);
        if (n != null && n >= min && n <= max) onChange(n);
      }}
      onBlur={() => {
        setFocused(false);
        const n = parse(draft);
        const final = n == null ? value : Math.min(max, Math.max(min, n));
        setDraft(String(final));
        if (final !== value) onChange(final);
      }}
    />
  );
}
