import { elapsedMs, remainingSec } from "@focusdeck/core";
import { MAC_SOUND } from "./sounds";
import i18n from "../i18n";
import { timer } from "../data/pomodoro";
import { isDesktop } from "./native";

/**
 * Connects the app to the macOS shell: the menu-bar countdown, the notification when a session ends,
 * the tray's start/pause item and opening links in the default browser.
 * Those first two run on the Rust side (see src-tauri/src/lib.rs) so they keep working when the window is closed.
 */
export async function initDesktop(): Promise<void> {
  if (!isDesktop) return;
  const [{ invoke }, { listen }, notification, opener] = await Promise.all([
    import("@tauri-apps/api/core"),
    import("@tauri-apps/api/event"),
    import("@tauri-apps/plugin-notification"),
    import("@tauri-apps/plugin-opener"),
  ]);

  // ask for notification permission once, up front, so the first "session finished" is not lost
  try {
    if (!(await notification.isPermissionGranted())) await notification.requestPermission();
  } catch {
    /* the user can still enable it in System Settings */
  }

  // 1. tell Rust what the timer is doing whenever it starts, pauses, resumes or ends
  let lastKey = "";
  const push = () => {
    const { state, cfg } = timer.getSnapshot();
    const key = [cfg.soundEnabled, cfg.sound, cfg.soundVolume, cfg.soundRepeat, state.status, state.phase, state.startedAt, state.segmentStart, state.accumulatedMs, state.plannedSec, state.stopwatch, i18n.language].join("|");
    if (key === lastKey) return;
    lastKey = key;
    const now = Date.now();
    const left = remainingSec(state, now);
    const counted = Math.floor(elapsedMs(state, now) / 1000);
    const active = state.status !== "idle";
    const info = active
      ? {
          id: String(state.startedAt),
          running: state.status === "running",
          paused: state.status === "paused",
          // a stopwatch counts up: the menu bar shows time since `endMs` (its virtual start) and never notifies
          countUp: !!state.stopwatch,
          endMs: state.stopwatch ? now - elapsedMs(state, now) : now + left * 1000,
          remainingSec: state.stopwatch ? counted : left,
          prefix: state.stopwatch ? "⏱" : state.phase === "focus" ? "\u{1F345}" : "☕",
          doneTitle: "Kairos",
          doneBody: state.phase === "focus" ? i18n.t("timer.notifyFocusDone") : i18n.t("timer.notifyBreakDone"),
          sound: cfg.soundEnabled ? MAC_SOUND[cfg.sound] : null,
          volume: cfg.soundVolume,
          repeat: cfg.soundRepeat,
        }
      : null;
    void invoke("timer_sync", { info });
  };
  timer.subscribe(push);
  push();

  // 2. start / pause from the menu-bar item
  await listen("tray-toggle", () => {
    const { state } = timer.getSnapshot();
    if (state.status === "idle") void timer.start(state.label);
    else if (state.status === "running") void timer.pause();
    else void timer.resume();
  });

  // 3. links open in the default browser (the web view would otherwise ignore target=_blank)
  document.addEventListener("click", (e) => {
    const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
    if (a && /^https?:\/\//i.test(a.href)) {
      e.preventDefault();
      void opener.openUrl(a.href);
    }
  });


}
