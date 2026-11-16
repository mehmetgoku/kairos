import type { TFunction } from "i18next";
import type { FrequencyRule } from "@focusdeck/core";

/** Localized weekday name for an ISO weekday (1 = Monday). */
export function weekdayName(iso: number, lang: string, style: "short" | "long" | "narrow" = "short"): string {
  return new Intl.DateTimeFormat(lang, { weekday: style, timeZone: "UTC" }).format(new Date(Date.UTC(2024, 0, iso))); // 2024-01-01 is a Monday
}

export function monthName(m: number, lang: string): string {
  return new Intl.DateTimeFormat(lang, { month: "long", timeZone: "UTC" }).format(new Date(Date.UTC(2024, m - 1, 1)));
}

export function freqLabel(rule: FrequencyRule, t: TFunction, lang: string): string {
  switch (rule.type) {
    case "daily":
      return t("habits.freq.daily");
    case "weekdays":
      return [...rule.days].sort().map((d) => weekdayName(d, lang)).join(" · ");
    case "every_n_days":
      return t("habits.freq.everyN", { n: rule.n });
    case "x_per_week":
      return t("habits.freq.xWeek", { count: rule.count });
    case "x_per_month":
      return t("habits.freq.xMonth", { count: rule.count });
    case "monthly_day":
      return t("habits.freq.monthlyDay", { day: rule.day });
    case "monthly_nth_weekday":
      return t("habits.freq.nthWeekday", { nth: t(`habits.nth.${rule.nth}`), weekday: weekdayName(rule.weekday, lang, "long") });
    case "yearly":
      return t("habits.freq.yearly", { month: monthName(rule.month, lang), day: rule.day });
  }
}
