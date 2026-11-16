import { useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { dismissUpdate, getUpdateState, installUpdate, subscribeUpdates } from "../lib/updater";
import { Icon } from "./Icon";

/** Floating notice when a newer version is ready; the Settings page has the full update controls. */
export function UpdatePrompt() {
  const { t } = useTranslation();
  const u = useSyncExternalStore(subscribeUpdates, getUpdateState);
  if (u.phase !== "available") return null;
  return (
    <div className="update-toast" role="status">
      <Icon name="download" size={18} />
      <span>{t("update.available")}{u.version ? ` (${u.version})` : ""}</span>
      <button className="btn sm primary" onClick={() => void installUpdate()}>{t("update.install")}</button>
      <button className="icon" onClick={dismissUpdate} aria-label={t("update.later")}><Icon name="x" size={16} /></button>
    </div>
  );
}
