/**
 * Pomodoro timer as a pure state machine. All time is derived from timestamps
 * (never from a ticking counter), so the timer stays correct across reloads,
 * sleeping laptops and background tabs.
 */
export type Phase = "focus" | "short" | "long";
export type TimerStatus = "idle" | "running" | "paused";

export interface PomodoroConfig {
  focusMin: number;
  shortMin: number;
  longMin: number;
  longEvery: number; // long break after this many focus sessions
  autoStartBreaks: boolean;
  autoStartFocus: boolean;
  dailyGoalMin: number;
  /** Cancelled focus sessions shorter than this are discarded (accidental starts). */
  minRecordSec: number;
  /** Sound when a session ends. */
  soundEnabled: boolean;
  sound: ToneId;
  /** 0..1 */
  soundVolume: number;
  /** How many times the sound plays. */
  soundRepeat: number;
}

/** End-of-session sounds. The browser synthesizes them; the Mac app maps each to a system sound. */
export const TONE_IDS = ["bell", "chime", "ding", "gong", "calm", "beep"] as const;
export type ToneId = (typeof TONE_IDS)[number];
export const SOUND_REPEATS = [1, 3, 5] as const;

export const DEFAULT_CONFIG: PomodoroConfig = {
  focusMin: 25,
  shortMin: 5,
  longMin: 15,
  longEvery: 4,
  autoStartBreaks: false,
  autoStartFocus: false,
  dailyGoalMin: 120,
  minRecordSec: 60,
  soundEnabled: true,
  sound: "bell",
  soundVolume: 0.7,
  soundRepeat: 1,
};

export interface TimerState {
  phase: Phase;
  status: TimerStatus;
  plannedSec: number;
  startedAt: number | null; // when this session first started
  segmentStart: number | null; // start of the current running stretch
  accumulatedMs: number; // time elapsed in earlier stretches (before pauses)
  cycle: number; // focus sessions completed in the current cycle
  label: string | null; // what the user is working on
  taskId: string | null; // linked task, if any
}

export interface SessionRecord {
  type: Phase;
  plannedSec: number;
  actualSec: number;
  startedAt: number;
  endedAt: number;
  status: "completed" | "cancelled";
  label: string | null;
  taskId: string | null;
}

export function phaseSec(cfg: PomodoroConfig, phase: Phase): number {
  return (phase === "focus" ? cfg.focusMin : phase === "short" ? cfg.shortMin : cfg.longMin) * 60;
}

export function initialState(cfg: PomodoroConfig = DEFAULT_CONFIG, phase: Phase = "focus", cycle = 0): TimerState {
  return { phase, status: "idle", plannedSec: phaseSec(cfg, phase), startedAt: null, segmentStart: null, accumulatedMs: 0, cycle, label: null, taskId: null };
}

export function elapsedMs(s: TimerState, now: number): number {
  return s.accumulatedMs + (s.status === "running" && s.segmentStart != null ? Math.max(0, now - s.segmentStart) : 0);
}

export function remainingSec(s: TimerState, now: number): number {
  if (s.status === "idle") return s.plannedSec;
  return Math.max(0, Math.ceil((s.plannedSec * 1000 - elapsedMs(s, now)) / 1000));
}

export function isFinished(s: TimerState, now: number): boolean {
  return s.status === "running" && elapsedMs(s, now) >= s.plannedSec * 1000;
}

export function start(s: TimerState, now: number, label?: string | null): TimerState {
  if (s.status !== "idle") return s;
  return { ...s, status: "running", startedAt: now, segmentStart: now, accumulatedMs: 0, label: label ?? s.label };
}

export function pause(s: TimerState, now: number): TimerState {
  if (s.status !== "running") return s;
  return { ...s, status: "paused", accumulatedMs: elapsedMs(s, now), segmentStart: null };
}

export function resume(s: TimerState, now: number): TimerState {
  if (s.status !== "paused") return s;
  return { ...s, status: "running", segmentStart: now };
}

/** Switch phase manually; only while idle. */
export function setPhase(s: TimerState, cfg: PomodoroConfig, phase: Phase): TimerState {
  if (s.status !== "idle") return s;
  return { ...initialState(cfg, phase, s.cycle), label: s.label, taskId: s.taskId };
}

/** Change the label without touching the timer. */
export function setLabel(s: TimerState, label: string | null): TimerState {
  return { ...s, label };
}

/** Link a task (its title becomes the label). */
export function setTask(s: TimerState, taskId: string | null, label: string | null): TimerState {
  return { ...s, taskId, label };
}

export function nextPhaseAfterFocus(cycleAfter: number, cfg: PomodoroConfig): Phase {
  return cycleAfter % cfg.longEvery === 0 ? "long" : "short";
}

export interface FinishResult {
  /** Session to persist, or null when nothing should be recorded. */
  session: SessionRecord | null;
  /** Idle state for the next phase. */
  next: TimerState;
  /** True if the next phase should start automatically. */
  autoStart: boolean;
  completed: boolean;
}

/**
 * Ends the current session, either because the time ran out or because the
 * user skipped/stopped it. A session counts as completed when elapsed >= planned.
 */
export function finish(s: TimerState, now: number, cfg: PomodoroConfig): FinishResult {
  if (s.status === "idle" || s.startedAt == null) {
    return { session: null, next: s, autoStart: false, completed: false };
  }
  const elapsed = elapsedMs(s, now);
  const completed = elapsed >= s.plannedSec * 1000;
  const actualSec = Math.min(Math.round(elapsed / 1000), s.plannedSec);
  // If the app was closed past the end, the session ended when time ran out, not now.
  const overshootMs = completed && s.status === "running" ? elapsed - s.plannedSec * 1000 : 0;
  const endedAt = now - overshootMs;

  let record = true;
  if (s.phase === "focus" && !completed && actualSec < cfg.minRecordSec) record = false;
  if (s.phase !== "focus" && !completed) record = false; // skipped breaks are not data

  const session: SessionRecord | null = record
    ? { type: s.phase, plannedSec: s.plannedSec, actualSec, startedAt: s.startedAt, endedAt, status: completed ? "completed" : "cancelled", label: s.label, taskId: s.taskId }
    : null;

  let next: TimerState;
  let autoStart: boolean;
  if (s.phase === "focus") {
    if (completed) {
      const cycle = s.cycle + 1;
      const phase = nextPhaseAfterFocus(cycle, cfg);
      next = { ...initialState(cfg, phase, cycle), label: s.label, taskId: s.taskId };
      autoStart = cfg.autoStartBreaks;
    } else {
      next = { ...initialState(cfg, "focus", s.cycle), label: s.label, taskId: s.taskId };
      autoStart = false;
    }
  } else {
    next = { ...initialState(cfg, "focus", s.phase === "long" ? 0 : s.cycle), label: s.label, taskId: s.taskId };
    autoStart = completed && cfg.autoStartFocus;
  }
  return { session, next, autoStart, completed };
}

/** Index (1-based) of the focus session within the current cycle, for the dots UI. */
export function cycleProgress(s: TimerState, cfg: PomodoroConfig) {
  return { done: s.cycle % cfg.longEvery, total: cfg.longEvery };
}

export function formatClock(sec: number): string {
  const m = Math.floor(sec / 60);
  const r = sec % 60;
  return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
}
