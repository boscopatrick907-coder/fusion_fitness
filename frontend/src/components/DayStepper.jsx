import { ChevronLeft, ChevronRight } from "lucide-react";
import { useId } from "react";

import { t } from "../i18n/index.js";
import { formatDateDouala } from "../utils/format.js";
import styles from "./DayStepper.module.css";

/** Add whole days to an ISO date (YYYY-MM-DD), in UTC so no timezone shifts. */
export function shiftIsoDate(iso, days) {
  const [y, m, d] = iso.split("-").map(Number);
  const next = new Date(Date.UTC(y, m - 1, d + days));
  return next.toISOString().slice(0, 10);
}

/**
 * Pick a day: "‹  Today · 05 Dec 2026  ›".
 *
 * Why not a plain <input type="date">: phones show it in the phone's own
 * format, often MM/DD/YYYY, which reads as the wrong day in Cameroon.
 * Here the date is always written out ("05 Dec 2026"); the native calendar
 * still opens when the label is tapped, because the real input sits on top
 * of it, invisible.
 */
export default function DayStepper({ label, value, onChange, max, min }) {
  const inputId = useId();
  const canGoForward = !max || value < max;
  const canGoBack = !min || value > min;
  const isToday = max && value === max;

  return (
    <div className={styles.wrap}>
      <span className={styles.label} id={`${inputId}-label`}>
        {label}
      </span>
      <div className={styles.stepper}>
        <button
          type="button"
          className={styles.arrow}
          onClick={() => onChange(shiftIsoDate(value, -1))}
          disabled={!canGoBack}
          aria-label={t("common.previousDay")}
        >
          <ChevronLeft size={20} aria-hidden="true" />
        </button>

        <label className={styles.day} htmlFor={inputId}>
          <span className={styles.dayText}>
            {isToday ? `${t("common.today")} · ` : ""}
            {formatDateDouala(value)}
          </span>
          <input
            id={inputId}
            className={styles.nativeInput}
            type="date"
            value={value}
            max={max}
            min={min}
            aria-labelledby={`${inputId}-label`}
            onChange={(event) => event.target.value && onChange(event.target.value)}
          />
        </label>

        <button
          type="button"
          className={styles.arrow}
          onClick={() => onChange(shiftIsoDate(value, 1))}
          disabled={!canGoForward}
          aria-label={t("common.nextDay")}
        >
          <ChevronRight size={20} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
