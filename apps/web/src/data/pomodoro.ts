import {
  DEFAULT_CONFIG,
  type PomodoroConfig,
  type SessionRecord,
  type TimerState,
  finish,
  initialState,
  isFinished,
  pause,
  resetStopwatch,
  remainingSec,
  resume,
  setLabel,
  setPhase,
  setMode,
  setTask,
  start,
  type Phase,
  type TimerMode,
} from "@focusdeck/core";
import i18n from "../i18n";
import { APP_NAME } from "../lib/brand";
import { isDesktop } from "../lib/native";
import { playTone, unlockAudio } from "../lib/sounds";
import { db } from "./db";
import { repo } from "./index-repo";

const SETTINGS_ID = "pomodoro";

export async function loadConfig(): Promise<PomodoroConfig> {
  const row = await db.settings.get(SETTINGS_ID);
  return { ...DEFAULT_CONFIG, ...((row?.value as Partial<PomodoroConfig> | undefined) ?? {}) };
}

export async function saveConfig(cfg: PomodoroConfig): Promise<void> {
  const row = await db.settings.get(SETTINGS_ID);
  if (row) await repo.update("settings", SETTINGS_ID, { value: cfg });
  else await repo.create("settings", { id: SETTINGS_ID, value: cfg });
}

export async function recordSession(rec: SessionRecord) {
  const task = rec.taskId ? await db.tasks.get(rec.taskId) : undefined;
  return repo.create("sessions", {
    type: rec.type,
    plannedSec: rec.plannedSec,
    actualSec: rec.actualSec,
    startedAt: rec.startedAt,
    endedAt: rec.endedAt,
    status: rec.status,
    label: rec.label,
    taskId: rec.taskId,
    projectId: (task?.projectId as string | null | undefined) ?? null,
  });
}

export interface LastSession {
  id: string;
  taskId: string | null;
  label: string | null;
}

export interface TimerSnapshot {
  lastSession: LastSession | null;
  state: TimerState;
  cfg: PomodoroConfig;
  now: number;
  ready: boolean;
}

/** Owns the running timer: persists state, ticks, records sessions, notifies. */
export class TimerController {
  private snap: TimerSnapshot = { lastSession: null, state: initialState(), cfg: DEFAULT_CONFIG, now: Date.now(), ready: false };
  private listeners = new Set<() => void>();
  private interval: ReturnType<typeof setInterval> | null = null;
  private initPromise: Promise<void> | null = null;

  subscribe = (l: () => void) => {
    this.listeners.add(l);
    void this.init();
    return () => this.listeners.delete(l);
  };
  getSnapshot = () => this.snap;

  private set(patch: Partial<TimerSnapshot>) {
    this.snap = { ...this.snap, ...patch, now: Date.now() };
    for (const l of this.listeners) l();
  }

  init(): Promise<void> {
    this.initPromise ??= (async () => {
      const cfg = await loadConfig();
      const saved = (await db.meta.get("timer"))?.value as TimerState | undefined;
      // an idle timer follows the saved mode; a running/paused one keeps what it was started as
      const state = saved && saved.status !== "idle" ? { ...initialState(cfg), ...saved, taskId: saved.taskId ?? null } : saved ? { ...initialState(cfg, saved.phase, saved.cycle), label: saved.label ?? null, taskId: saved.taskId ?? null } : initialState(cfg);
      this.set({ cfg, state, ready: true });
      await this.tick(); // finishes a session that ran out while the app was closed
      this.interval = setInterval(() => void this.tick(), 250);
    })();
    return this.initPromise;
  }

  private async persist(state: TimerState) {
    await db.meta.put({ key: "timer", value: state });
  }

  private async update(state: TimerState) {
    this.set({ state });
    await this.persist(state);
  }

  async tick() {
    const { state, cfg } = this.snap;
    if (isFinished(state, Date.now())) await this.end(true);
    else if (state.status === "running") this.set({});
    void cfg;
  }

  async start(label?: string | null) {
    unlockAudio(); // must run inside the click handler, before any await
    await ensureNotificationPermission();
    await this.update(start(this.snap.state, Date.now(), label));
  }
  pause = () => this.update(pause(this.snap.state, Date.now()));
  resume = () => this.update(resume(this.snap.state, Date.now()));
  setPhase = (p: Phase) => this.update(setPhase(this.snap.state, this.snap.cfg, p));
  /** Pomodoro or stopwatch; remembered for next time. */
  async setMode(mode: TimerMode) {
    const r = setMode(this.snap.state, this.snap.cfg, mode);
    if (r.state === this.snap.state) return;
    await saveConfig(r.cfg);
    this.set({ cfg: r.cfg, state: r.state });
    await this.persist(r.state);
  }
  setLabel = (l: string | null) => this.update(setLabel(this.snap.state, l));
  setTask = (id: string | null, title: string | null) => this.update(setTask(this.snap.state, id, title));

  /** Ends the current session (natural end, or user stop/skip). */
  async end(natural = false) {
    const now = Date.now();
    const { state, cfg } = this.snap;
    const r = finish(state, now, cfg);
    if (r.session) {
      const row = await recordSession(r.session);
      if (r.session.type === "focus" && r.completed) {
        this.set({ lastSession: { id: row.id, taskId: r.session.taskId, label: r.session.label } });
      }
    }
    if (natural && r.completed && !state.stopwatch) notifyDone(state.phase, cfg);
    let next = r.next;
    if (r.autoStart) next = start(next, now);
    await this.update(next);
  }

  /** Throws away the stopwatch's time without saving it. */
  resetStopwatch = () => this.update(resetStopwatch(this.snap.state, this.snap.cfg));

  dismissLastSession = () => this.set({ lastSession: null });

  async applyConfig(cfg: PomodoroConfig) {
    await saveConfig(cfg);
    const st = this.snap.state;
    // Re-size an idle timer to the new durations; a running one keeps its planned time.
    const state = st.status === "idle" ? { ...setPhase(st, cfg, st.phase) } : st;
    this.set({ cfg, state });
    await this.persist(state);
  }

  remaining(): number {
    return remainingSec(this.snap.state, Date.now());
  }
}

export const timer = new TimerController();

async function ensureNotificationPermission() {
  if (isDesktop) return; // the desktop shell asks once at launch and sends the notification itself
  if (typeof Notification !== "undefined" && Notification.permission === "default") {
    try {
      await Notification.requestPermission();
    } catch {
      /* ignore */
    }
  }
}

function notifyDone(phase: Phase, cfg: PomodoroConfig) {
  if (isDesktop) return; // sent natively by the Rust side so it also fires when the window is closed
  if (cfg.soundEnabled) void playTone(cfg.sound, cfg.soundVolume, cfg.soundRepeat);
  if (typeof Notification === "undefined" || Notification.permission !== "granted") return;
  const body = phase === "focus" ? i18n.t("timer.notifyFocusDone") : i18n.t("timer.notifyBreakDone");
  try {
    new Notification(APP_NAME, { body, icon: "/icon.svg" });
  } catch {
    /* some mobile browsers require a service worker; the beep still plays */
  }
}
