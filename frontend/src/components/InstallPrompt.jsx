import { Share, SquarePlus, X } from "lucide-react";
import { useLocation } from "react-router-dom";

import { t } from "../i18n/index.js";
import { useInstallStore } from "../pwa/install.js";
import Button from "./Button.jsx";
import styles from "./InstallPrompt.module.css";

/**
 * "Installer Fusion Fitness": shown at the bottom of the screen until the app
 * is installed (or the person taps "Plus tard", then again after 3 days).
 */
export default function InstallPrompt() {
  // A plain string from the store, so the panel updates when it changes.
  const mode = useInstallStore((s) => s.mode());
  const install = useInstallStore((s) => s.install);
  const snooze = useInstallStore((s) => s.snooze);
  // Not on the login screen: it would cover the PIN field. It appears right after.
  const { pathname } = useLocation();
  if (!mode || pathname.startsWith("/login")) return null;

  return (
    <aside className={styles.panel} role="dialog" aria-labelledby="install-title">
      <img src="/icon-192.png" alt="" className={styles.icon} width="48" height="48" />
      <div className={styles.body}>
        <p id="install-title" className={styles.title}>{t("install.title")}</p>
        {mode === "android" ? (
          <p className={styles.text}>{t("install.why")}</p>
        ) : (
          <p className={styles.text}>
            {t("install.iosStep1")} <Share size={15} aria-label={t("install.shareIcon")} className={styles.inlineIcon} />{" "}
            {t("install.iosStep2")} <SquarePlus size={15} aria-hidden="true" className={styles.inlineIcon} />{" "}
            <strong>{t("install.iosAction")}</strong>.
          </p>
        )}
        <div className={styles.actions}>
          {mode === "android" ? (
            <Button variant="ink" size="md" onClick={install}>
              {t("install.action")}
            </Button>
          ) : null}
          <Button variant="secondary" size="md" onClick={snooze}>
            {t("install.later")}
          </Button>
        </div>
      </div>
      <button type="button" className={styles.close} onClick={snooze} aria-label={t("common.close")}>
        <X size={18} aria-hidden="true" />
      </button>
    </aside>
  );
}
