import { isDesktop } from "./native";

/**
 * One place that knows whether a newer version exists and how to install it.
 *  - Browser / installed PWA: the service worker downloads the new build; installing = activate it and reload.
 *  - Desktop app: the Tauri updater downloads a signed build from our own site, replaces the app and relaunches.
 */
export type UpdatePhase = "idle" | "checking" | "uptodate" | "available" | "installing" | "error";

export interface UpdateState {
  phase: UpdatePhase;
  /** Version label of the new build, when known (desktop: "0.2.0"). */
  version: string | null;
  notes: string | null;
  /** 0..1 while downloading on desktop; null when unknown. */
  progress: number | null;
  error: string | null;
  checkedAt: number | null;
}

let state: UpdateState = { phase: "idle", version: null, notes: null, progress: null, error: null, checkedAt: null };
const listeners = new Set<() => void>();
const set = (patch: Partial<UpdateState>) => {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
};

export const subscribeUpdates = (l: () => void) => (listeners.add(l), () => listeners.delete(l));
export const getUpdateState = () => state;
export const dismissUpdate = () => set({ phase: "uptodate" });

// ---------- web (service worker) ----------
let swRegistration: ServiceWorkerRegistration | undefined;
let applyWebUpdate: ((reload?: boolean) => Promise<void>) | null = null;

async function initWeb() {
  const { registerSW } = await import("virtual:pwa-register");
  applyWebUpdate = registerSW({
    onNeedRefresh: () => set({ phase: "available", version: null }),
    onRegisteredSW: (_url, reg) => {
      swRegistration = reg;
    },
  });
}

async function checkWeb() {
  if (!swRegistration) throw new Error("not-ready");
  await swRegistration.update();
  // a new worker installs in the background; give it a moment, then see whether one is waiting
  for (let i = 0; i < 20; i++) {
    if (swRegistration.waiting) {
      set({ phase: "available" });
      return;
    }
    if (!swRegistration.installing && i > 3) break;
    await new Promise((r) => setTimeout(r, 250));
  }
  if (state.phase !== "available") set({ phase: "uptodate" });
}

// ---------- desktop (Tauri updater) ----------
type DesktopUpdate = { version: string; body?: string | null; downloadAndInstall: (cb?: (e: { event: string; data?: { contentLength?: number; chunkLength?: number } }) => void) => Promise<void> };
let desktopUpdate: DesktopUpdate | null = null;

async function checkDesktop() {
  const { check } = await import("@tauri-apps/plugin-updater");
  const found = (await check()) as DesktopUpdate | null;
  desktopUpdate = found;
  if (found) set({ phase: "available", version: found.version, notes: found.body ?? null });
  else set({ phase: "uptodate", version: null, notes: null });
}

async function installDesktop() {
  if (!desktopUpdate) throw new Error("No update to install");
  let total = 0;
  let received = 0;
  await desktopUpdate.downloadAndInstall((e) => {
    if (e.event === "Started") total = e.data?.contentLength ?? 0;
    if (e.event === "Progress") {
      received += e.data?.chunkLength ?? 0;
      set({ progress: total ? Math.min(1, received / total) : null });
    }
  });
  const { relaunch } = await import("@tauri-apps/plugin-process");
  await relaunch();
}

// ---------- public API ----------
export async function checkForUpdate(): Promise<void> {
  if (state.phase === "checking" || state.phase === "installing") return;
  set({ phase: "checking", error: null });
  try {
    if (isDesktop) await checkDesktop();
    else await checkWeb();
    set({ checkedAt: Date.now() });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    // no service worker (dev server, private window): there is nothing to update, not an error
    set({ phase: msg === "not-ready" ? "uptodate" : "error", error: msg === "not-ready" ? null : msg, checkedAt: Date.now() });
  }
}

export async function installUpdate(): Promise<void> {
  set({ phase: "installing", progress: null, error: null });
  try {
    if (isDesktop) await installDesktop();
    else if (applyWebUpdate) await applyWebUpdate(true);
    else window.location.reload();
  } catch (e) {
    set({ phase: "error", error: e instanceof Error ? e.message : String(e) });
  }
}

/** Starts background checks: once at launch, then every hour. */
export function startUpdateChecks(): void {
  if (!isDesktop && import.meta.env.DEV) return; // the dev server has no service worker
  if (!isDesktop) void initWeb().then(() => void checkForUpdate());
  else void checkForUpdate();
  setInterval(() => void checkForUpdate(), 3_600_000);
}
