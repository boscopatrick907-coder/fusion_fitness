import { CloudUpload, WifiOff } from "lucide-react";
import { useEffect, useState } from "react";

import { t } from "../i18n/index.js";
import styles from "./OfflineBanner.module.css";

/**
 * Sticky network & pending-sync banner.
 * Renders nothing when online with zero queued items.
 */
export default function OfflineBanner({
  isOnline,
  pendingCount = 0,
  isSyncing = false,
  onSyncNow,
  className = "",
}) {
  const [browserOnline, setBrowserOnline] = useState(() =>
    typeof navigator !== "undefined" ? navigator.onLine : true
  );

  useEffect(() => {
    function handleOnline() {
      setBrowserOnline(true);
    }
    function handleOffline() {
      setBrowserOnline(false);
    }

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  const effectiveOnline = typeof isOnline === "boolean" ? isOnline : browserOnline;

  if (effectiveOnline && pendingCount === 0) {
    return null;
  }

  let message;
  if (!effectiveOnline && pendingCount > 0) {
    message = t("common.offlineWithPending", { count: pendingCount });
  } else if (!effectiveOnline) {
    message = t("common.offlineBanner");
  } else {
    message = t("common.onlineWithPending", { count: pendingCount });
  }

  const toneClass = !effectiveOnline ? styles.offline : styles.pending;

  return (
    <div
      className={`${styles.banner} ${toneClass} ${className}`.trim()}
      role="status"
      aria-live="polite"
    >
      <div className={styles.messageGroup}>
        <span className={styles.icon} aria-hidden="true">
          {!effectiveOnline ? <WifiOff size={16} /> : <CloudUpload size={16} />}
        </span>
        <span className={styles.text}>{message}</span>
      </div>

      {effectiveOnline && pendingCount > 0 && typeof onSyncNow === "function" ? (
        <button
          type="button"
          className={styles.syncButton}
          onClick={onSyncNow}
          disabled={isSyncing}
        >
          {isSyncing ? t("common.syncing") : t("common.syncNow")}
        </button>
      ) : null}
    </div>
  );
}
