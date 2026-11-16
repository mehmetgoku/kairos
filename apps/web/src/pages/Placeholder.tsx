import { useTranslation } from "react-i18next";

export function Placeholder({ name }: { name: string }) {
  const { t } = useTranslation();
  return (
    <section>
      <h1>{t(`nav.${name}`)}</h1>
      <p className="muted">{t("common.comingSoon")}</p>
    </section>
  );
}
