import { useServerStatusStore } from "../api/serverStatusStore.js";
import { t } from "../i18n/index.js";
import BrandMark from "./BrandMark.jsx";
import styles from "./BrandedLoader.module.css";

/**
 * The app's loading screen: the name in the serif, a thin raspberry line that
 * moves, and one calm sentence. When the server is starting up (first visit
 * of the morning), it says so in plain words instead of a technical warning.
 */
export default function BrandedLoader({ label }) {
  const isWaking = useServerStatusStore((state) => state.isWaking);
  return (
    <div className={styles.viewport} role="status" aria-live="polite">
      <div className={styles.inner}>
        <BrandMark size={64} tile />
        <p className={styles.brand}>Fusion Fitness</p>
        <div className={styles.track} aria-hidden="true">
          <span className={styles.bar} />
        </div>
        <p className={styles.text}>{label || t("common.loadingPage")}</p>
        {isWaking ? <p className={styles.hint}>{t("common.firstVisitHint")}</p> : null}
      </div>
    </div>
  );
}
