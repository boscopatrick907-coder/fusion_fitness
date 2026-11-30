import { AlertTriangle, CheckCircle2, Info, X, XCircle } from "lucide-react";

import { t } from "../i18n/index.js";
import styles from "./Toast.module.css";
import { useToastStore } from "./toastStore.js";

const VARIANT_ICONS = {
  info: Info,
  success: CheckCircle2,
  warning: AlertTriangle,
  error: XCircle,
};

/**
 * Global toast notification stack anchored cleanly above the mobile bottom bar.
 */
export function ToastContainer() {
  const toasts = useToastStore((state) => state.toasts);
  const removeToast = useToastStore((state) => state.removeToast);

  if (toasts.length === 0) {
    return null;
  }

  return (
    <div className={styles.container} aria-live="polite" aria-relevant="additions text">
      {toasts.map((toast) => {
        const Icon = VARIANT_ICONS[toast.variant] || Info;
        const isError = toast.variant === "error";

        return (
          <div
            key={toast.id}
            className={`${styles.toast} ${styles[toast.variant] || styles.info}`}
            role={isError ? "alert" : "status"}
          >
            <span className={styles.icon} aria-hidden="true">
              <Icon size={18} strokeWidth={2.3} />
            </span>

            <div className={styles.content}>
              {toast.title ? <p className={styles.title}>{toast.title}</p> : null}
              {toast.message ? <p className={styles.message}>{toast.message}</p> : null}
            </div>

            <button
              type="button"
              className={styles.dismiss}
              onClick={() => removeToast(toast.id)}
              aria-label={t("common.dismissNotification")}
            >
              <X size={18} strokeWidth={2.3} aria-hidden="true" />
            </button>
          </div>
        );
      })}
    </div>
  );
}

export default ToastContainer;
