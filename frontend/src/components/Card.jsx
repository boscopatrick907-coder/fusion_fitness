import styles from "./Card.module.css";

/**
 * 20px rounded container with pink-tinted shadow.
 * Supports polymorphic `as` element (e.g. "section", "article", "button").
 */
export default function Card({
  tinted = false,
  interactive = false,
  padding = "md",
  as: Component = "div",
  className = "",
  children,
  ...rest
}) {
  const classes = [
    styles.card,
    tinted ? styles.tinted : "",
    styles[padding] || styles.md,
    interactive ? styles.interactive : "",
    className,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <Component className={classes} {...rest}>
      {children}
    </Component>
  );
}
