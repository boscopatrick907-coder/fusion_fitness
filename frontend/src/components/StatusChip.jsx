import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  Lock,
  Snowflake,
  Unlock,
  XCircle,
} from "lucide-react";

import { t } from "../i18n/index.js";
import styles from "./StatusChip.module.css";

const STATUS_ICONS = {
  active: CheckCircle2,
  expiring_soon: AlertTriangle,
  expired: XCircle,
  frozen: Snowflake,
  cancelled: Ban,
  open: Unlock,
  closed: Lock,
};

/**
 * High-contrast status pill chip for subscriptions, payments, and daily sales.
 */
export default function StatusChip({
  status = "active",
  label,
  size = "md",
  icon = true,
  className = "",
}) {
  const IconComponent = STATUS_ICONS[status] || CheckCircle2;
  const resolvedLabel = label || t(`status.${status}`);

  const classes = [
    styles.chip,
    styles[status] || styles.active,
    styles[size] || styles.md,
    className,
  ]
    .filter(Boolean)
    .join(" ");

  const iconSize = size === "sm" ? 13 : 15;

  return (
    <span className={classes}>
      {icon === true ? (
        <span className={styles.icon} aria-hidden="true">
          <IconComponent size={iconSize} strokeWidth={2.4} />
        </span>
      ) : icon ? (
        <span className={styles.icon} aria-hidden="true">
          {icon}
        </span>
      ) : null}
      <span>{resolvedLabel}</span>
    </span>
  );
}
