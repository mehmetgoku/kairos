import { useRegisterSW } from "virtual:pwa-register/react";
import { useTranslation } from "react-i18next";
import { isDesktop } from "../lib/native";

const HOUR = 3_600_000;

/** Tells people when a newer version has been downloaded and applies it on request. */
/** The desktop app has no service worker; it is updated by installing a new build. */
export function UpdatePrompt() {
  return isDesktop ? null : <WebUpdatePrompt />;
}

function WebUpdatePrompt() {
  const { t } = useTranslation();
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_url, registration) {
      // long-running installed apps check for a new version every hour as well as on launch
      if (registration) setInterval(() => void registration.update(), HOUR);
    },
  });
  if (!needRefresh) return null;
  return (
    <div className="update-toast" role="status">
      <span>{t("update.available")}</span>
      <button className="btn sm primary" onClick={() => void updateServiceWorker(true)}>{t("update.reload")}</button>
      <button className="btn sm" onClick={() => setNeedRefresh(false)} aria-label={t("update.later")}>×</button>
    </div>
  );
}
