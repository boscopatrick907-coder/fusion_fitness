import { CircleUser, Languages, LogOut, Moon, Sun } from "lucide-react";
import { useState } from "react";
import { createPortal } from "react-dom";

import { getLocale, setLocale, t } from "../i18n/index.js";
import { getTheme, setTheme } from "../theme/theme.js";
import Button from "./Button.jsx";
import Modal from "./Modal.jsx";
import styles from "./AccountMenu.module.css";

const ROLE_KEYS = {
  owner: "staff.roleOwner",
  main_manager: "staff.roleMainManager",
  service_manager: "staff.roleServiceManager",
  coach: "staff.roleCoach",
};

/**
 * One header button for everything set once and rarely touched: language,
 * light/dark, sign out. Keeps the header for the screen itself.
 */
export default function AccountMenu({ user, onSignOut, isSigningOut = false }) {
  const [open, setOpen] = useState(false);
  const [theme, setLocalTheme] = useState(getTheme);
  const nextLocale = getLocale() === "fr" ? "en" : "fr";
  const roleKey = ROLE_KEYS[user?.role];

  function toggleTheme() {
    const next = theme === "dark" ? "light" : "dark";
    setTheme(next);
    setLocalTheme(next);
  }

  return (
    <>
      <button
        type="button"
        className={styles.trigger}
        aria-label={t("account.open")}
        title={t("account.open")}
        onClick={() => setOpen(true)}
      >
        <CircleUser size={22} aria-hidden="true" />
      </button>

      {/* Rendered at the page root: the sticky header would otherwise keep the
          sheet underneath the bottom navigation. */}
      {createPortal(
        <Modal
          open={open}
          onClose={() => setOpen(false)}
          title={user?.name || t("account.title")}
          description={roleKey ? t(roleKey) : undefined}
          size="sm"
        >
          <ul className={styles.list}>
            <li>
              <button
                type="button"
                className={styles.row}
                onClick={toggleTheme}
              >
                {theme === "dark" ? (
                  <Sun size={18} aria-hidden="true" />
                ) : (
                  <Moon size={18} aria-hidden="true" />
                )}
                <span className={styles.rowLabel}>{t("account.theme")}</span>
                <span className={styles.rowValue}>
                  {t(
                    theme === "dark"
                      ? "account.themeDark"
                      : "account.themeLight",
                  )}
                </span>
              </button>
            </li>
            <li>
              <button
                type="button"
                className={styles.row}
                aria-label={t("common.languageSwitchLabel")}
                onClick={() => setLocale(nextLocale)}
              >
                <Languages size={18} aria-hidden="true" />
                <span className={styles.rowLabel}>{t("account.language")}</span>
                <span className={styles.rowValue}>
                  {t("account.languageName")}
                </span>
              </button>
            </li>
          </ul>
          <Button
            variant="secondary"
            fullWidth
            onClick={onSignOut}
            loading={isSigningOut}
            icon={<LogOut size={18} aria-hidden="true" />}
          >
            {t("auth.signOut")}
          </Button>
        </Modal>,
        document.body,
      )}
    </>
  );
}
