import styles from "./EmptyState.module.css";

/**
 * Friendly empty-state card with optional icon, guidance text, and action button.
 */
export default function EmptyState({
  icon,
  title,
  description,
  action,
  className = "",
}) {
  return (
    <div className={`${styles.empty} ${className}`.trim()}>
      {icon ? (
        <div className={styles.iconBadge} aria-hidden="true">
          {icon}
        </div>
      ) : null}

      <h3 className={styles.title}>{title}</h3>

      {description ? <p className={styles.description}>{description}</p> : null}

      {action ? <div className={styles.action}>{action}</div> : null}
    </div>
  );
}
