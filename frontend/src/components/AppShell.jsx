import { NavLink, useLocation } from "react-router-dom";

import { t } from "../i18n/index.js";
import styles from "./AppShell.module.css";
import LanguageSwitch from "./LanguageSwitch.jsx";
import ThemeSwitch from "./ThemeSwitch.jsx";
import OfflineBanner from "./OfflineBanner.jsx";
import ToastContainer from "./Toast.jsx";

/**
 * Mobile-first application shell with sticky header, offline banner,
 * scrollable main area, global toast stack, and sticky bottom navigation.
 */
export default function AppShell({
  title,
  subtitle,
  headerAction,
  navItems = [],
  offlineBannerProps = {},
  children,
}) {
  const hasNav = navItems.length > 1;
  const { pathname } = useLocation();
  // An item can stay active on related pages too (e.g. "More" while on /sales).
  const isUnder = (paths = []) => paths.some((p) => pathname === p || pathname.startsWith(`${p}/`));

  return (
    <div className={styles.shell}>
      <div className={styles.stickyTop}>
        <header className={styles.header}>
          <div className={styles.brandGroup}>
            <h1 className={styles.title}>{title}</h1>
            {subtitle ? <p className={styles.subtitle}>{subtitle}</p> : null}
          </div>

          <div className={styles.headerAction}>
            <ThemeSwitch />
            <LanguageSwitch />
            {headerAction}
          </div>
        </header>

        <OfflineBanner {...offlineBannerProps} />
      </div>

      <main className={`${styles.main} ${hasNav ? styles.mainWithNav : ""}`.trim()}>
        {children}
      </main>

      <ToastContainer />

      {hasNav ? (
        <nav className={styles.bottomNav} aria-label="Primary navigation">
          {navItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                `${styles.navItem} ${isActive || isUnder(item.activePaths) ? styles.navItemActive : ""}`.trim()
              }
            >
              <span className={styles.navIconWrap}>
                {item.icon}
                {typeof item.badge === "number" && item.badge > 0 ? (
                  <span className={styles.badge} aria-label={t("nav.pendingBadge", { count: item.badge })}>
                    {item.badge > 99 ? "99+" : item.badge}
                  </span>
                ) : null}
              </span>
              <span className={styles.navLabel}>{item.label}</span>
            </NavLink>
          ))}
        </nav>
      ) : null}
    </div>
  );
}
