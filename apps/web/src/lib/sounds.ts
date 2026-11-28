import type { ToneId } from "@focusdeck/core";
import { isDesktop } from "./native";

/**
 * End-of-session sounds, synthesized with Web Audio (no audio files to download or cache).
 * In the Mac app each tone maps to a built-in macOS system sound, played natively so it also
 * works while the window is closed.
 */
interface Voice {
  freq: number;
  at: number; // seconds after the start of the tone
  dur: number;
  type?: OscillatorType;
  gain?: number;
  /** Extra [frequency ratio, relative level] pairs; bell-like sounds use inharmonic ratios. */
  partials?: [number, number][];
}

const TONES: Record<ToneId, Voice[]> = {
  bell: [{ freq: 880, at: 0, dur: 2.8, partials: [[2.76, 0.55], [5.4, 0.28], [8.93, 0.14]] }],
  chime: [
    { freq: 1046.5, at: 0, dur: 1.5, partials: [[2, 0.2]] },
    { freq: 1318.5, at: 0.22, dur: 1.5, partials: [[2, 0.2]] },
    { freq: 1568, at: 0.44, dur: 2.0, partials: [[2, 0.2]] },
  ],
  ding: [{ freq: 1319, at: 0, dur: 1.1, type: "triangle", partials: [[3, 0.15]] }],
  gong: [{ freq: 196, at: 0, dur: 4.2, partials: [[1.5, 0.5], [2.01, 0.42], [2.76, 0.3], [4.1, 0.18]] }],
  calm: [
    { freq: 659.3, at: 0, dur: 1.8 },
    { freq: 493.9, at: 0.4, dur: 2.4 },
  ],
  beep: [0, 0.26, 0.52].map((at) => ({ freq: 1000, at, dur: 0.15, type: "square" as const, gain: 0.2 })),
};

/** The built-in macOS sound that stands in for each tone in the desktop app. */
export const MAC_SOUND: Record<ToneId, string> = { bell: "Glass", chime: "Hero", ding: "Tink", gong: "Submarine", calm: "Bottle", beep: "Morse" };

let ctx: AudioContext | null = null;
function context(): AudioContext | null {
  try {
    ctx ??= new AudioContext();
    return ctx;
  } catch {
    return null;
  }
}

/** Browsers only allow sound after a tap or click. Call this from one (e.g. pressing Start) so the end sound can play later. */
export function unlockAudio(): void {
  const c = context();
  if (c && c.state === "suspended") void c.resume();
}

const toneLength = (id: ToneId) => Math.max(...TONES[id].map((v) => v.at + v.dur));

function schedule(c: AudioContext, v: Voice, start: number, volume: number) {
  const peak = Math.max(0.0001, volume * (v.gain ?? 0.34));
  for (const [ratio, level] of [[1, 1], ...(v.partials ?? [])] as [number, number][]) {
    const osc = c.createOscillator();
    const env = c.createGain();
    osc.type = v.type ?? "sine";
    osc.frequency.value = v.freq * ratio;
    // higher partials die away sooner, which is what makes it sound like metal rather than a flat tone
    const end = start + v.dur / Math.sqrt(ratio);
    env.gain.setValueAtTime(0.0001, start);
    env.gain.exponentialRampToValueAtTime(peak * level, start + 0.006);
    env.gain.exponentialRampToValueAtTime(0.0001, end);
    osc.connect(env).connect(c.destination);
    osc.start(start);
    osc.stop(end + 0.05);
  }
}

/** Plays a tone `repeat` times. Repeats are scheduled on the audio clock, so they stay on time even if timers are throttled. */
export async function playTone(id: ToneId, volume: number, repeat = 1): Promise<void> {
  const vol = Math.min(1, Math.max(0, volume));
  if (isDesktop) {
    const { invoke } = await import("@tauri-apps/api/core");
    await invoke("play_sound", { name: MAC_SOUND[id], volume: vol, repeat });
    return;
  }
  const c = context();
  if (!c) return;
  // Do not wait for resume(): without a user gesture it can stay pending. Sounds are scheduled either way and start once the context runs.
  if (c.state === "suspended") void c.resume().catch(() => undefined);
  const gap = toneLength(id) + 0.35;
  const t0 = c.currentTime + 0.03;
  for (let r = 0; r < Math.max(1, repeat); r++) for (const v of TONES[id]) schedule(c, v, t0 + r * gap, vol);
}
