import { ChevronRight } from "lucide-react";
import { Link } from "react-router-dom";

import Card from "../components/Card.jsx";
import { getMoreItemsForUser } from "../auth/roles.js";
import { useSessionStore } from "../auth/sessionStore.js";
import { t } from "../i18n/index.js";
import styles from "./MorePage.module.css";

/**
 * "More" tab: the pages that do not fit in the five-item bottom bar
 * (main manager: sales, services, staff).
 */
export default function MorePage() {
  const user = useSessionStore((state) => state.user);
  const items = getMoreItemsForUser(user);

  return (
    <section className={styles.page} aria-labelledby="more-title">
      <header className={styles.head}>
        <h2 id="more-title" className={styles.title}>{t("more.title")}</h2>
        <p className={styles.description}>{t("more.description")}</p>
      </header>
      <ul className={styles.list}>
        {items.map((item) => (
          <li key={item.to}>
            <Card as={Link} to={item.to} interactive padding="md" className={styles.row}>
              <span className={styles.icon}>{item.icon}</span>
              <span className={styles.text}>
                <span className={styles.label}>{item.label}</span>
                <span className={styles.hint}>{item.description}</span>
              </span>
              <ChevronRight size={20} aria-hidden="true" className={styles.chevron} />
            </Card>
          </li>
        ))}
      </ul>
    </section>
  );
}
