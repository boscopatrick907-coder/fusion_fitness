import { t } from "../i18n/index.js";
import styles from "./RingProgress.module.css";

/**
 * Lightweight SVG circular progress indicator (no external chart library).
 */
export default function RingProgress({
  value = 0,
  max = 100,
  label,
  sublabel,
  tone = "primary",
  size = 84,
  strokeWidth = 8,
  ariaLabel,
  className = "",
}) {
  const safeMax = max > 0 ? max : 100;
  const clampedValue = Math.min(Math.max(Number(value) || 0, 0), safeMax);
  const ratio = clampedValue / safeMax;

  const radius = Math.max((size - strokeWidth) / 2, 1);
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - ratio);

  const defaultLabel =
    typeof label === "string" || typeof label === "number"
      ? [label, sublabel].filter((part) => part !== undefined && part !== "").join(" ")
      : t("common.progress");
  const resolvedAriaLabel = ariaLabel || defaultLabel;

  const classes = [styles.wrapper, styles[tone] || styles.primary, className]
    .filter(Boolean)
    .join(" ");

  return (
    <div
      className={classes}
      style={{ width: size, height: size }}
      role="progressbar"
      aria-valuenow={clampedValue}
      aria-valuemin={0}
      aria-valuemax={safeMax}
      aria-label={resolvedAriaLabel}
    >
      <svg className={styles.svg} width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <circle
          className={styles.track}
          cx={size / 2}
          cy={size / 2}
          r={radius}
          strokeWidth={strokeWidth}
        />
        <circle
          className={styles.progress}
          cx={size / 2}
          cy={size / 2}
          r={radius}
          strokeWidth={strokeWidth}
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
        />
      </svg>

      {(label !== undefined || sublabel !== undefined) && (
        <div className={styles.center}>
          {label !== undefined && <span className={styles.label}>{label}</span>}
          {sublabel !== undefined && <span className={styles.sublabel}>{sublabel}</span>}
        </div>
      )}
    </div>
  );
}
