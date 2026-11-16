import { useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { checkForUpdate, getUpdateState, installUpdate, subscribeUpdates } from "../lib/updater";
import { isDesktop } from "../lib/native";
import { Icon } from "./Icon";

const BUILD = typeof __BUILD_TIME__ === "string" ? __BUILD_TIME__ : "dev";

export function UpdateSettings() {
  const { t, i18n } = useTranslation();
  const u = useSyncExternalStore(subscribeUpdates, getUpdateState);
  const busy = u.phase === "checking" || u.phase === "installing";
  const checked = u.checkedAt ? new Intl.DateTimeFormat(i18n.language, { timeStyle: "short" }).format(u.checkedAt) : null;

  const title =
    u.phase === "available" ? t("updates.availableTitle", { version: u.version ?? "" }).replace(" ()", "")
    : u.phase === "installing" ? t("updates.installing")
    : u.phase === "checking" ? t("updates.checking")
    : u.phase === "error" ? t("updates.errorTitle")
    : u.phase === "uptodate" ? t("updates.upToDate")
    : t("updates.title");
  const sub =
    u.phase === "available" ? t(isDesktop ? "updates.availableDesktop" : "updates.availableWeb")
    : u.phase === "error" ? u.error
    : u.phase === "uptodate" && checked ? t("updates.checkedAt", { time: checked })
    : t("updates.idleHelp");

  return (
    <div className="panel">
      <h3>{t("updates.heading")}</h3>
      <div className={`update-card ${u.phase === "uptodate" ? "ready" : ""}`}>
        <div className="update-icon"><Icon name={u.phase === "available" ? "download" : u.phase === "uptodate" ? "check" : "refresh"} size={22} /></div>
        <div className="update-body">
          <strong>{title}</strong>
          <span className={u.phase === "error" ? "error small" : "muted small"}>{sub}</span>
          {u.phase === "installing" && <div className="update-progress"><i style={{ width: `${Math.round((u.progress ?? 0.08) * 100)}%` }} /></div>}
          {u.phase === "available" && u.notes && <p className="muted small">{u.notes}</p>}
        </div>
        {u.phase === "available" ? (
          <button className="btn primary" onClick={() => void installUpdate()} disabled={busy}><Icon name="download" size={18} />{t("updates.install")}</button>
        ) : (
          <button className="btn" onClick={() => void checkForUpdate()} disabled={busy}><Icon name="refresh" size={18} />{busy ? t("updates.checking") : t("updates.check")}</button>
        )}
      </div>
      <p className="muted small" style={{ marginBottom: 0 }}>{t("settings.version")}: <code>{BUILD}</code> · {isDesktop ? t("updates.desktopApp") : t("updates.webApp")}</p>
    </div>
  );
}
