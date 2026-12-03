import { CloudUpload, Loader2, WifiOff } from "lucide-react";
import { useEffect, useState } from "react";

import { useServerStatusStore } from "../api/serverStatusStore.js";
import { t } from "../i18n/index.js";
import styles from "./OfflineBanner.module.css";

/**
 * Sticky network, cold-start wake-up & pending-sync banner.
 * Renders nothing when online with zero queued items and no slow wake-up request.
 */
export default function OfflineBanner({
  isOnline,
  pendingCount = 0,
  isSyncing = false,
  onSyncNow,
  className = "",
}) {
  const isServerWaking = useServerStatusStore((state) => state.isWaking);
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

  if (effectiveOnline && pendingCount === 0 && !isServerWaking) {
    return null;
  }

  let message;
  let toneClass = styles.pending;
  let iconElement = <CloudUpload size={16} />;

  if (!effectiveOnline && pendingCount > 0) {
    message = t("common.offlineWithPending", { count: pendingCount });
    toneClass = styles.offline;
    iconElement = <WifiOff size={16} />;
  } else if (!effectiveOnline) {
    message = t("common.offlineBanner");
    toneClass = styles.offline;
    iconElement = <WifiOff size={16} />;
  } else if (pendingCount > 0) {
    message = t("common.onlineWithPending", { count: pendingCount });
    toneClass = styles.pending;
    iconElement = <CloudUpload size={16} />;
  } else {
    message = t("common.serverWakingUp");
    toneClass = styles.waking;
    iconElement = <Loader2 size={16} className={styles.wakingIcon} />;
  }

  return (
    <div
      className={`${styles.banner} ${toneClass} ${className}`.trim()}
      role="status"
      aria-live="polite"
    >
      <div className={styles.messageGroup}>
        <span className={styles.icon} aria-hidden="true">
          {iconElement}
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
