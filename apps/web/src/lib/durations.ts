import type { PomodoroConfig, Phase } from "@focusdeck/core";

/** Allowed lengths in minutes, shared by Settings and the click-to-edit clock so they can never disagree. */
export const DURATION_LIMITS = {
  focusMin: [1, 180],
  shortMin: [1, 60],
  longMin: [1, 120],
} as const;

export const PHASE_DURATION_KEY: Record<Phase, "focusMin" | "shortMin" | "longMin"> = {
  focus: "focusMin",
  short: "shortMin",
  long: "longMin",
};

export const phaseMinutes = (cfg: PomodoroConfig, phase: Phase) => cfg[PHASE_DURATION_KEY[phase]];

/** "25", "25:00" or "25 min" -> 25 (seconds are ignored). null when it is not a usable number. */
export function parseMinutes(input: string): number | null {
  const m = /^\s*(\d{1,3})(?::\d{0,2})?\s*(?:m|min|dk)?\s*$/i.exec(input);
  return m ? Number(m[1]) : null;
}
