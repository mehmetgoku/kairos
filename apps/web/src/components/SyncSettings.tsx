import { useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { eraseLocalData, sync } from "../data/sync/controller";
import { confirmDelete } from "../lib/confirm";
import { RequestTimeout, measureConnection } from "../data/sync/supabase";

export function SyncSettings() {
  const { t, i18n } = useTranslation();
  const s = useSyncExternalStore(sync.subscribe, sync.getSnapshot);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: "error" | "info"; text: string } | null>(null);
  const [working, setWorking] = useState<"in" | "up" | null>(null);
  const [probe, setProbe] = useState<{ running: boolean; ms: number[] | null }>({ running: false, ms: null });

  async function runProbe() {
    setProbe({ running: true, ms: null });
    setProbe({ running: false, ms: await measureConnection() });
  }

  async function submit(mode: "in" | "up") {
    setMsg(null);
    if (!/^\S+@\S+\.\S+$/.test(email)) return setMsg({ kind: "error", text: t("sync.badEmail") });
    if (password.length < 8) return setMsg({ kind: "error", text: t("sync.shortPassword") });
    setBusy(true);
    setWorking(mode);
    try {
      if (mode === "in") await sync.signIn(email, password);
      else if (!(await sync.signUp(email, password))) setMsg({ kind: "info", text: t("sync.confirmEmail") });
      setPassword("");
    } catch (e) {
      const text = e instanceof Error ? e.message : String(e);
      setMsg({ kind: "error", text: e instanceof RequestTimeout ? t("sync.timeout") : /fetch|network|load failed/i.test(text) ? t("sync.unreachable") : text });
    } finally {
      setBusy(false);
      setWorking(null);
    }
  }

  const when = s.lastSyncedAt ? new Intl.DateTimeFormat(i18n.language, { dateStyle: "short", timeStyle: "short" }).format(s.lastSyncedAt) : t("sync.never");

  return (
    <div className="panel">
      <h3>{t("sync.title")}</h3>

      {s.state === "unconfigured" && (
        <>
          <p>{t("sync.unconfigured")}</p>
          <p className="muted small">{t("sync.unconfiguredHelp")}</p>
        </>
      )}

      {s.state === "signed-out" && (
        <form className="sync-form" onSubmit={(e) => { e.preventDefault(); void submit("in"); }}>
          <p className="muted small">{t("sync.intro")}</p>
          <label className="field"><span>{t("sync.email")}</span>
            <input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          <label className="field"><span>{t("sync.password")}</span>
            <input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          </label>
          <div className="row">
            <button className="btn primary sm" type="submit" disabled={busy}>{working === "in" ? t("sync.signingIn") : t("sync.signIn")}</button>
            <button className="btn sm" type="button" disabled={busy} onClick={() => void submit("up")}>{working === "up" ? t("sync.creating") : t("sync.signUp")}</button>
          </div>
          {busy && <p className="muted small" role="status">{t("sync.slowHint")}</p>}
        </form>
      )}

      {s.state === "account-conflict" && (
        <div>
          <p>{t("sync.conflict", { email: s.email ?? "" })}</p>
          <div className="row">
            <button className="btn sm primary" onClick={() => void sync.resolveConflict("merge")}>{t("sync.conflictMerge")}</button>
            <button className="btn sm danger" onClick={() => void confirmDelete(t("sync.conflictEraseConfirm"), t("sync.conflictErase"), t("common.cancel"), t("common.areYouSure")).then((ok) => { if (ok) void sync.resolveConflict("erase"); })}>{t("sync.conflictErase")}</button>
            <button className="btn sm" onClick={() => void sync.signOut()}>{t("sync.signOut")}</button>
          </div>
        </div>
      )}

      {(s.state === "idle" || s.state === "syncing" || s.state === "error") && (
        <div>
          <p>{t("sync.signedInAs")} <strong>{s.email}</strong></p>
          <p className={s.state === "error" ? "error" : "muted"}>
            {s.state === "syncing" ? t("sync.syncing") : s.state === "error" ? `${t("sync.error")}: ${/fetch|network|load failed/i.test(s.error ?? "") ? t("sync.unreachable") : s.error}` : `${t("sync.synced")} · ${when}`}
            {s.pending > 0 && ` · ${t("sync.pending", { count: s.pending })}`}
          </p>
          <div className="row">
            <button className="btn sm primary" onClick={() => void sync.syncNow()} disabled={s.state === "syncing"}>{t("sync.now")}</button>
            <button className="btn sm" onClick={() => void sync.signOut()}>{t("sync.signOut")}</button>
          </div>
        </div>
      )}

      {msg && <p className={msg.kind === "error" ? "error small" : "muted small"} role="alert">{msg.text}</p>}

      {s.state !== "unconfigured" && (
        <div className="probe">
          <button className="btn sm" type="button" onClick={() => void runProbe()} disabled={probe.running}>{probe.running ? t("sync.testing") : t("sync.test")}</button>
          {probe.ms && (
            <p className="muted small" role="status">
              {probe.ms.map((v, i) => (v < 0 ? t("sync.testFailed") : `${i === 0 ? t("sync.testFirst") : `#${i + 1}`}: ${v} ms`)).join(" · ")}
              <br />
              {probe.ms.some((v) => v < 0) ? t("sync.verdictFail") : probe.ms[0]! > 2500 && Math.max(...probe.ms.slice(1)) < 1500 ? t("sync.verdictSetup") : Math.min(...probe.ms) > 1500 ? t("sync.verdictSlow") : t("sync.verdictOk")}
            </p>
          )}
        </div>
      )}

      <hr className="sep" />
      <p className="muted small">{t("sync.eraseHelp")}</p>
      <button className="btn sm danger" onClick={() => void confirmDelete(t("sync.eraseConfirm"), t("sync.erase"), t("common.cancel"), t("common.areYouSure")).then((ok) => { if (ok) void eraseLocalData(); })}>{t("sync.erase")}</button>
    </div>
  );
}

/** Small status line for the sidebar. */
export function SyncBadge() {
  const { t } = useTranslation();
  const s = useSyncExternalStore(sync.subscribe, sync.getSnapshot);
  if (s.state === "unconfigured" || s.state === "signed-out") return null;
  const label = s.state === "syncing" ? t("sync.syncing") : s.state === "error" ? t("sync.error") : s.state === "account-conflict" ? t("sync.attention") : s.pending > 0 ? t("sync.pending", { count: s.pending }) : t("sync.synced");
  return <div className={`sync-badge ${s.state}`} title={s.error ?? ""}>{label}</div>;
}
