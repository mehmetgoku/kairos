import type { RealtimeChannel, SupabaseClient, Session } from "@supabase/supabase-js";
import { db } from "../db";
import { repo } from "../index-repo";
import { SyncEngine } from "./engine";
import { SupabaseTransport, createSupabase } from "./supabase";

export type SyncState = "unconfigured" | "signed-out" | "idle" | "syncing" | "error" | "account-conflict";

export interface SyncStatus {
  state: SyncState;
  email: string | null;
  lastSyncedAt: number | null;
  pending: number;
  error: string | null;
}

const POLL_MS = 60_000;
const DEBOUNCE_MS = 1_500;
const BACKOFF = [5_000, 15_000, 60_000, 300_000];

/** Wipes everything on this device (the device id is kept). Nothing is deleted from the server. */
export async function eraseLocalData(): Promise<void> {
  const tables = [db.projects, db.tasks, db.sessions, db.notes, db.tags, db.habits, db.habit_logs, db.settings, db.mindmaps, db.mind_nodes, db.changes, db.fieldClock];
  await db.transaction("rw", [...tables, db.meta], async () => {
    await Promise.all(tables.map((t) => t.clear()));
    for (const key of ["timer", "hlc", "syncCursor", "lastSyncedAt"]) await db.meta.delete(key);
  });
  localStorage.removeItem("focusdeck.dayEndMin");
}

class SyncController {
  private client: SupabaseClient | null = createSupabase();
  private engine: SyncEngine | null = null;
  private listeners = new Set<() => void>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private poll: ReturnType<typeof setInterval> | null = null;
  private channel: RealtimeChannel | null = null;
  private failures = 0;
  private started = false;
  private userId: string | null = null;
  private unhook: (() => void) | null = null;
  private status: SyncStatus = { state: this.client ? "signed-out" : "unconfigured", email: null, lastSyncedAt: null, pending: 0, error: null };

  subscribe = (l: () => void) => {
    this.listeners.add(l);
    void this.init();
    return () => this.listeners.delete(l);
  };
  getSnapshot = () => this.status;
  private set(patch: Partial<SyncStatus>) {
    this.status = { ...this.status, ...patch };
    this.listeners.forEach((l) => l());
  }

  private initPromise: Promise<void> | null = null;
  init(): Promise<void> {
    this.initPromise ??= (async () => {
      if (!this.client) return;
      const last = await db.meta.get("lastSyncedAt");
      this.set({ lastSyncedAt: (last?.value as number | undefined) ?? null });
      this.client.auth.onAuthStateChange((_evt, session) => void this.onSession(session));
      const { data } = await this.client.auth.getSession();
      await this.onSession(data.session);
    })();
    return this.initPromise;
  }

  // ---------- auth ----------

  async signIn(email: string, password: string): Promise<void> {
    if (!this.client) throw new Error("Sync is not configured");
    const { error } = await this.client.auth.signInWithPassword({ email: email.trim(), password });
    if (error) throw new Error(error.message);
  }

  /** Resolves true when the account is ready, false when the email must be confirmed first. */
  async signUp(email: string, password: string): Promise<boolean> {
    if (!this.client) throw new Error("Sync is not configured");
    const { data, error } = await this.client.auth.signUp({ email: email.trim(), password });
    if (error) throw new Error(error.message);
    return Boolean(data.session);
  }

  async signOut(): Promise<void> {
    this.stop();
    await this.client?.auth.signOut();
  }

  private async onSession(session: Session | null): Promise<void> {
    if (!session) {
      this.stop();
      this.userId = null;
      this.set({ state: "signed-out", email: null, error: null });
      return;
    }
    this.userId = session.user.id;
    this.set({ email: session.user.email ?? null, error: null });
    const owner = (await db.meta.get("syncUserId"))?.value as string | undefined;
    if (owner && owner !== session.user.id) {
      // This device holds data synced with a different account. Never mix them silently.
      this.stop();
      this.set({ state: "account-conflict" });
      return;
    }
    if (!owner) await db.meta.put({ key: "syncUserId", value: session.user.id });
    this.start();
  }

  /** The user chose what to do with the other account's data on this device. */
  async resolveConflict(choice: "merge" | "erase"): Promise<void> {
    if (!this.userId) return;
    if (choice === "erase") await eraseLocalData();
    else {
      // Re-send everything to the new account and read its data from the beginning.
      await db.changes.toCollection().modify({ synced: 0 });
      await db.meta.delete("syncCursor");
    }
    await db.meta.put({ key: "syncUserId", value: this.userId });
    this.start();
  }

  // ---------- engine lifecycle ----------

  private start() {
    if (!this.client || !this.userId || this.started) return;
    this.started = true;
    this.engine = new SyncEngine(db, repo, new SupabaseTransport(this.client));
    this.set({ state: "idle" });
    const nudge = () => this.schedule(500);
    window.addEventListener("online", nudge);
    document.addEventListener("visibilitychange", this.onVisible);
    // Local writes (synced === 0) trigger an upload shortly afterwards; applying remote rows does not.
    const onCreate = (_key: unknown, obj: { synced?: number }) => {
      if (obj.synced === 0) this.schedule(DEBOUNCE_MS);
    };
    db.changes.hook("creating").subscribe(onCreate);
    this.unhook = () => {
      window.removeEventListener("online", nudge);
      document.removeEventListener("visibilitychange", this.onVisible);
      db.changes.hook("creating").unsubscribe(onCreate);
    };
    this.poll = setInterval(() => this.schedule(0), POLL_MS);
    this.channel = this.client
      .channel("focusdeck-changes")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "changes", filter: `user_id=eq.${this.userId}` }, () => this.schedule(300))
      .subscribe();
    this.schedule(0);
  }

  private onVisible = () => {
    if (document.visibilityState === "visible") this.schedule(300);
  };

  private stop() {
    this.started = false;
    this.engine = null;
    if (this.timer) clearTimeout(this.timer);
    if (this.poll) clearInterval(this.poll);
    this.timer = this.poll = null;
    this.unhook?.();
    this.unhook = null;
    if (this.channel && this.client) void this.client.removeChannel(this.channel);
    this.channel = null;
  }

  schedule(delay: number) {
    if (!this.started) return;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.syncNow(), delay);
  }

  async syncNow(): Promise<void> {
    const engine = this.engine;
    if (!engine || !this.started) return;
    if (typeof navigator !== "undefined" && navigator.onLine === false) return;
    this.set({ state: "syncing" });
    try {
      await engine.syncOnce();
      this.failures = 0;
      const now = Date.now();
      await db.meta.put({ key: "lastSyncedAt", value: now });
      this.set({ state: "idle", error: null, lastSyncedAt: now, pending: await engine.pendingCount() });
    } catch (e) {
      this.failures++;
      this.set({ state: "error", error: e instanceof Error ? e.message : String(e), pending: await engine.pendingCount().catch(() => 0) });
      this.schedule(BACKOFF[Math.min(this.failures - 1, BACKOFF.length - 1)]!);
    }
  }
}

export const sync = new SyncController();
