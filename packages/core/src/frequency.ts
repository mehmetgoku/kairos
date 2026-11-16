import { type DateStr, addDays, daysInMonth, diffDays, isoWeekday, parts } from "./dates";

/** ISO weekday numbers: 1 = Monday ... 7 = Sunday. */
export type FrequencyRule =
  | { type: "daily" }
  | { type: "weekdays"; days: readonly number[] }
  | { type: "every_n_days"; n: number }
  | { type: "monthly_day"; day: number } // day > month length clamps to the last day
  | { type: "monthly_nth_weekday"; nth: 1 | 2 | 3 | 4 | -1; weekday: number } // e.g. first Monday, last Friday
  | { type: "yearly"; month: number; day: number }
  | { type: "x_per_week"; count: number } // flexible: any days
  | { type: "x_per_month"; count: number };

export type FlexibleRule = Extract<FrequencyRule, { type: "x_per_week" | "x_per_month" }>;

export function isFlexible(rule: FrequencyRule): rule is FlexibleRule {
  return rule.type === "x_per_week" || rule.type === "x_per_month";
}

export interface Schedule {
  startDate: DateStr;
  endDate?: DateStr | null;
}

/** Validates a rule; returns an error message or null. */
export function validateRule(rule: FrequencyRule): string | null {
  switch (rule.type) {
    case "daily":
      return null;
    case "weekdays":
      return rule.days.length > 0 && rule.days.every((d) => Number.isInteger(d) && d >= 1 && d <= 7)
        ? null
        : "weekdays must be 1-7";
    case "every_n_days":
      return Number.isInteger(rule.n) && rule.n >= 1 ? null : "n must be >= 1";
    case "monthly_day":
      return Number.isInteger(rule.day) && rule.day >= 1 && rule.day <= 31 ? null : "day must be 1-31";
    case "monthly_nth_weekday":
      return rule.weekday >= 1 && rule.weekday <= 7 ? null : "weekday must be 1-7";
    case "yearly":
      return rule.month >= 1 && rule.month <= 12 && rule.day >= 1 && rule.day <= 31 ? null : "invalid month/day";
    case "x_per_week":
      return rule.count >= 1 && rule.count <= 7 ? null : "count must be 1-7";
    case "x_per_month":
      return rule.count >= 1 && rule.count <= 31 ? null : "count must be 1-31";
  }
}

/** Is `date` an occurrence of a fixed-day rule? Flexible rules have no fixed days (always false). */
export function isScheduledDay(rule: FrequencyRule, date: DateStr, s: Schedule): boolean {
  if (date < s.startDate) return false;
  if (s.endDate && date > s.endDate) return false;
  const p = parts(date);
  switch (rule.type) {
    case "daily":
      return true;
    case "weekdays":
      return rule.days.includes(isoWeekday(date));
    case "every_n_days":
      return diffDays(date, s.startDate) % rule.n === 0;
    case "monthly_day":
      return p.d === Math.min(rule.day, daysInMonth(p.y, p.m));
    case "monthly_nth_weekday": {
      if (isoWeekday(date) !== rule.weekday) return false;
      if (rule.nth === -1) return p.d + 7 > daysInMonth(p.y, p.m);
      return Math.ceil(p.d / 7) === rule.nth;
    }
    case "yearly": {
      const dim = daysInMonth(p.y, rule.month);
      return p.m === rule.month && p.d === Math.min(rule.day, dim);
    }
    case "x_per_week":
    case "x_per_month":
      return false;
  }
}

/** All occurrence dates of a fixed-day rule in [from, to]. */
export function occurrencesBetween(rule: FrequencyRule, from: DateStr, to: DateStr, s: Schedule): DateStr[] {
  const out: DateStr[] = [];
  const first = from < s.startDate ? s.startDate : from;
  for (let d = first; d <= to; d = addDays(d, 1)) {
    if (isScheduledDay(rule, d, s)) out.push(d);
  }
  return out;
}
