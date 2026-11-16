/** Device-local preferences (not synced). */
const KEY = "focusdeck.dayStartHour";

/** The "day" starts at this local hour; 3 means 02:30 still counts as the previous day. */
export function getDayStartHour(): number {
  const v = Number(localStorage.getItem(KEY));
  return Number.isInteger(v) && v >= 0 && v <= 11 ? v : 0;
}

export function setDayStartHour(h: number) {
  localStorage.setItem(KEY, String(Math.min(11, Math.max(0, Math.round(h)))));
}
