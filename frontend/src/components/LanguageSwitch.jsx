import { Languages } from "lucide-react";

import { getLocale, setLocale, t } from "../i18n/index.js";
import styles from "./LanguageSwitch.module.css";

/**
 * "English" / "Français": switches the whole app to the other language.
 * French is the default; the choice is remembered on this phone.
 */
export default function LanguageSwitch() {
  const next = getLocale() === "fr" ? "en" : "fr";
  return (
    <button
      type="button"
      className={styles.switch}
      lang={next}
      aria-label={t("common.languageSwitchLabel")}
      onClick={() => setLocale(next)}
    >
      <Languages size={16} aria-hidden="true" />
      <span>{t("common.languageSwitch")}</span>
    </button>
  );
}
