import { useId } from "react";

import styles from "./Field.module.css";

/**
 * Accessible mobile form input (16px font, >= 48px touch height, optional prefix/suffix).
 */
export default function Input({
  id,
  label,
  error,
  helper,
  prefix,
  suffix,
  required = false,
  disabled = false,
  className = "",
  inputClassName = "",
  ...rest
}) {
  const generatedId = useId();
  const inputId = id || generatedId;
  const helperId = helper ? `${inputId}-helper` : undefined;
  const errorId = error ? `${inputId}-error` : undefined;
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
          <label htmlFor={inputId} className={styles.label}>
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
        {prefix ? <span className={styles.prefix}>{prefix}</span> : null}
        <input
          id={inputId}
          className={`${styles.input} ${inputClassName}`.trim()}
          required={required}
          disabled={disabled}
          aria-invalid={Boolean(error) || undefined}
          aria-describedby={describedBy}
          {...rest}
        />
        {suffix ? <span className={styles.suffix}>{suffix}</span> : null}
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
