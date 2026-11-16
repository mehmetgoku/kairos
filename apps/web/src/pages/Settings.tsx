import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { LANGS, setLang, type Lang } from "../i18n";
import { repo } from "../data";

export function Settings() {
  const { t, i18n } = useTranslation();
  const [device, setDevice] = useState("");
  useEffect(() => {
    void repo.deviceId().then(setDevice);
  }, []);
  return (
    <section>
      <h1>{t("nav.settings")}</h1>
      <label className="field">
        <span>{t("settings.language")}</span>
        <select value={i18n.language} onChange={(e) => setLang(e.target.value as Lang)}>
          {LANGS.map((l) => (
            <option key={l} value={l}>
              {l === "en" ? t("settings.english") : t("settings.turkish")}
            </option>
          ))}
        </select>
      </label>
      <p className="muted">
        {t("settings.device")}: <code>{device}</code>
      </p>
    </section>
  );
}
