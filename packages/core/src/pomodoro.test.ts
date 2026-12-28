import { describe, expect, it } from "vitest";
import { DEFAULT_CONFIG as C, STOPWATCH_MAX_SEC, TONE_IDS, elapsedSec, finish, formatElapsed, resetStopwatch, setMode, formatClock, initialState, isFinished, pause, remainingSec, resume, setPhase, start } from "./index";

const T0 = 1_700_000_000_000;
const min = (n: number) => n * 60_000;

describe("pomodoro", () => {
  it("counts down from timestamps", () => {
    const s = start(initialState(C), T0);
    expect(remainingSec(s, T0)).toBe(1500);
    expect(remainingSec(s, T0 + min(10))).toBe(900);
    expect(isFinished(s, T0 + min(25))).toBe(true);
    expect(remainingSec(s, T0 + min(40))).toBe(0);
  });

  it("pause stops the clock and resume continues", () => {
    let s = start(initialState(C), T0);
    s = pause(s, T0 + min(5));
    expect(remainingSec(s, T0 + min(60))).toBe(1200); // frozen
    s = resume(s, T0 + min(60));
    expect(remainingSec(s, T0 + min(70))).toBe(600);
  });

  it("completed focus records a session and moves to a short break", () => {
    const s = start(initialState(C), T0, "write report");
    const r = finish(s, T0 + min(25), C);
    expect(r.completed).toBe(true);
    expect(r.session).toMatchObject({ type: "focus", actualSec: 1500, status: "completed", label: "write report", startedAt: T0 });
    expect(r.next).toMatchObject({ phase: "short", status: "idle", cycle: 1, plannedSec: 300 });
    expect(r.autoStart).toBe(false);
  });

  it("4th focus leads to a long break, then the cycle resets", () => {
    let s = initialState(C, "focus", 3);
    let r = finish(start(s, T0), T0 + min(25), C);
    expect(r.next.phase).toBe("long");
    expect(r.next.cycle).toBe(4);
    r = finish(start(r.next, T0 + min(30)), T0 + min(45), C);
    expect(r.next).toMatchObject({ phase: "focus", cycle: 0 });
  });

  it("late completion (app was closed) backdates the end time", () => {
    const s = start(initialState(C), T0);
    const r = finish(s, T0 + min(40), C);
    expect(r.session?.endedAt).toBe(T0 + min(25));
    expect(r.session?.actualSec).toBe(1500);
  });

  it("cancelling early records a cancelled session with actual time", () => {
    const r = finish(start(initialState(C), T0), T0 + min(10), C);
    expect(r.session).toMatchObject({ status: "cancelled", actualSec: 600 });
    expect(r.next).toMatchObject({ phase: "focus", cycle: 0 });
  });

  it("accidental starts under the minimum are discarded", () => {
    const r = finish(start(initialState(C), T0), T0 + 20_000, C);
    expect(r.session).toBeNull();
  });

  it("skipping a break records nothing; completing one records it", () => {
    const brk = start(initialState(C, "short", 1), T0);
    expect(finish(brk, T0 + min(2), C).session).toBeNull();
    const r = finish(brk, T0 + min(5), C);
    expect(r.session).toMatchObject({ type: "short", status: "completed" });
    expect(r.next.phase).toBe("focus");
  });

  it("auto-start flags", () => {
    const cfg = { ...C, autoStartBreaks: true, autoStartFocus: true };
    expect(finish(start(initialState(cfg), T0), T0 + min(25), cfg).autoStart).toBe(true);
    expect(finish(start(initialState(cfg, "short", 1), T0), T0 + min(5), cfg).autoStart).toBe(true);
  });

  it("manual phase switch only while idle", () => {
    const idle = initialState(C);
    expect(setPhase(idle, C, "long").plannedSec).toBe(900);
    const running = start(idle, T0);
    expect(setPhase(running, C, "long")).toBe(running);
  });

  it("formats the clock", () => {
    expect(formatClock(1500)).toBe("25:00");
    expect(formatClock(59)).toBe("00:59");
  });
});

describe("sound settings", () => {
  it("defaults are valid, and an older saved config without sound fields falls back to them", () => {
    expect(C.soundEnabled).toBe(true);
    expect(TONE_IDS).toContain(C.sound);
    expect(C.soundVolume).toBeGreaterThan(0);
    expect(C.soundVolume).toBeLessThanOrEqual(1);
    const old = { focusMin: 30 };
    const merged = { ...C, ...old };
    expect(merged.focusMin).toBe(30);
    expect(merged.sound).toBe("bell");
  });

  describe("stopwatch", () => {
    const SW = { ...C, mode: "stopwatch" as const };
    it("counts up and never finishes on its own before the cap", () => {
      const s = start(initialState(SW), T0);
      expect(s.stopwatch).toBe(true);
      expect(elapsedSec(s, T0 + min(90))).toBe(5400);
      expect(isFinished(s, T0 + min(90))).toBe(false);
      expect(remainingSec(s, T0 + min(90))).toBe(0);
      expect(isFinished(s, T0 + STOPWATCH_MAX_SEC * 1000)).toBe(true);
    });

    it("stopping records what was counted as a completed focus session", () => {
      let s = start(initialState(SW), T0, "reading");
      s = pause(s, T0 + min(10));
      s = resume(s, T0 + min(20));
      const r = finish(s, T0 + min(52), SW);
      expect(r.session).toMatchObject({ type: "focus", actualSec: 2520, plannedSec: 2520, status: "completed", label: "reading" });
      expect(r.next).toMatchObject({ status: "idle", stopwatch: true, phase: "focus", label: "reading" });
      expect(r.autoStart).toBe(false);
    });

    it("drops accidental starts and caps a forgotten stopwatch", () => {
      expect(finish(start(initialState(SW), T0), T0 + 20_000, SW).session).toBeNull();
      const r = finish(start(initialState(SW), T0), T0 + 30 * 3600_000, SW);
      expect(r.session?.actualSec).toBe(STOPWATCH_MAX_SEC);
      expect(r.session?.endedAt).toBe(T0 + STOPWATCH_MAX_SEC * 1000);
    });

    it("switches mode only while idle", () => {
      const m = setMode(initialState(C), C, "stopwatch");
      expect(m.cfg.mode).toBe("stopwatch");
      expect(m.state).toMatchObject({ stopwatch: true, plannedSec: 0 });
      const back = setMode(m.state, m.cfg, "pomodoro");
      expect(back.state).toMatchObject({ stopwatch: false, plannedSec: 1500 });
      const running = start(m.state, T0);
      expect(setMode(running, m.cfg, "pomodoro").state).toBe(running);
    });

    it("keeps its time across stops all day and ends the saved session at the last stop", () => {
      let s = start(initialState(SW), T0);
      s = pause(s, T0 + min(30));
      s = resume(s, T0 + min(120));
      s = pause(s, T0 + min(150));
      expect(elapsedSec(s, T0 + min(600))).toBe(3600); // stopped: nothing is lost, nothing is added
      const r = finish(s, T0 + min(600), SW);
      expect(r.session).toMatchObject({ actualSec: 3600, startedAt: T0, endedAt: T0 + min(150) });
      expect(resetStopwatch(s, SW)).toMatchObject({ status: "idle", stopwatch: true, accumulatedMs: 0 });
    });

    it("formats hours", () => {
      expect(formatElapsed(247)).toBe("04:07");
      expect(formatElapsed(3847)).toBe("1:04:07");
    });
  });
});
