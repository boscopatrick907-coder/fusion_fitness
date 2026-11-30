import { ChevronDown } from "lucide-react";
import { useId } from "react";

import styles from "./Field.module.css";

/**
 * Accessible mobile select input (16px font, >= 48px touch height, linked label/error).
 */
export default function Select({
  id,
  label,
  options = [],
  placeholder,
  error,
  helper,
  required = false,
  disabled = false,
  className = "",
  selectClassName = "",
  children,
  ...rest
}) {
  const generatedId = useId();
  const selectId = id || generatedId;
  const helperId = helper ? `${selectId}-helper` : undefined;
  const errorId = error ? `${selectId}-error` : undefined;
  const describedBy = [errorId, helperId].filter(Boolean).join(" ") || undefined;

  const wrapperClasses = [
    styles.controlWrap,
    error ? styles.hasError : "",
    disabled ? styles.disabled : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div className={`${styles.field} ${className}`.trim()}>
      {label ? (
        <div className={styles.labelRow}>
          <label htmlFor={selectId} className={styles.label}>
            {label}
            {required ? (
              <span className={styles.requiredMark} aria-hidden="true">
                *
              </span>
            ) : null}
          </label>
        </div>
      ) : null}

      <div className={wrapperClasses}>
        <select
          id={selectId}
          className={`${styles.select} ${selectClassName}`.trim()}
          required={required}
          disabled={disabled}
          aria-invalid={Boolean(error) || undefined}
          aria-describedby={describedBy}
          {...rest}
        >
          {placeholder ? (
            <option value="" disabled={required}>
              {placeholder}
            </option>
          ) : null}

          {options.map((option) => {
            if (typeof option === "string") {
              return (
                <option key={option} value={option}>
                  {option}
                </option>
              );
            }
            return (
              <option key={option.value} value={option.value} disabled={option.disabled}>
                {option.label}
              </option>
            );
          })}

          {children}
        </select>

        <span className={styles.selectChevron} aria-hidden="true">
          <ChevronDown size={18} strokeWidth={2.2} />
        </span>
      </div>

      {error ? (
        <p id={errorId} className={styles.error} role="alert">
          {error}
        </p>
      ) : null}
      {helper ? (
        <p id={helperId} className={styles.helper}>
          {helper}
        </p>
      ) : null}
    </div>
  );
}
